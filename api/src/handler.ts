import type { TableClient } from "@azure/data-tables";
import { isInsuranceTodoSetting, validateChange, validateEntry, type MutationResult, type VersionedRecord } from "../../shared/model";
import { validateTodo } from "../../shared/todo";
import { scrubLog } from "../../shared/logScrub";
import { authenticate, createUserSession, householdSuccessor, isSessionKey, logout, resumeSession, sessionCookie } from "./auth";
import { getConfig, HttpError } from "./config";
import { beginEntraSignIn, completeEntraSignIn, getAccountDetails, getHouseholdNames, redeemDeviceKey } from "./entra";
import { signInLocally } from "./localSignIn";
import { expenseLedger, todoLedger, type createLedger } from "./ledger";
import { createInvitation, listInvitations, revokeInvitation } from "./invitations";
import {
  createAdditionalHousehold, deleteAccount, deleteHousehold, insuranceTodoSetting, joinHousehold, leaveHousehold,
  listHouseholds, otherMemberJoined, remainingHousehold, removeOtherMember, renameHouseholdMember, switchHousehold
} from "./households";
import { consumeRateLimit, signInRateLimitKey } from "./rateLimit";
import { tables } from "./storage";

const headers = {
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer"
};
const json = (data: unknown, status = 200, extra?: Record<string, string>) =>
  new Response(JSON.stringify(data), { status, headers: { ...headers, ...extra } });

async function body(request: Request): Promise<Record<string, unknown>> {
  if (Number(request.headers.get("content-length") ?? 0) > 128_000) throw new HttpError(413, "Request too large.");
  const text = await request.text();
  if (Buffer.byteLength(text) > 128_000) throw new HttpError(413, "Request too large.");
  let data: unknown;
  try { data = JSON.parse(text); } catch { throw new HttpError(400, "Invalid JSON."); }
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new HttpError(400, "Expected a JSON object.");
  return data as Record<string, unknown>;
}

export async function handler(
  request: Request, logError: (message: string) => void = (message) => console.error(scrubLog(message))
): Promise<Response> {
  try {
    const config = getConfig();
    const url = new URL(request.url), path = url.pathname.replace(/^\/api\/?/, "").replace(/\/$/, "");
    if (request.method !== "GET" && request.method !== "POST") throw new HttpError(405, "Method not allowed.");
    if (path === "auth/local" && request.method === "POST") {
      if (request.headers.get("origin") !== config.origin) throw new HttpError(403, "Request origin is not allowed.");
      if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") {
        throw new HttpError(415, "Use application/json.");
      }
      const data = await body(request);
      if (!config.local || !config.localSignIn) throw new HttpError(404, "Endpoint not found.");
      const { auth } = await tables(config);
      const { cookie, deviceKey } = await signInLocally(config, auth, data.member);
      return json({ signedIn: true, deviceKey }, 200, { "Set-Cookie": cookie });
    }
    const { auth, ledger } = await tables(config);
    if (path === "auth/config" && request.method === "GET") {
      return json({
        entraEnabled: !!config.entra,
        localSignInEnabled: !!(config.local && config.localSignIn),
        newHouseholdsEnabled: config.allowNewHouseholds
      });
    }
    if (["auth/start", "auth/callback", "auth/resume"].includes(path)) {
      if (!config.local) {
        await consumeRateLimit(auth, signInRateLimitKey(request.headers.get("x-forwarded-for")), 20, 60_000);
      }
    }
    if (path === "auth/start" && request.method === "GET") return await beginEntraSignIn(config, auth);
    if (path === "auth/callback" && request.method === "GET") return await completeEntraSignIn(request, config, auth);
    if (request.method === "POST") {
      if (request.headers.get("origin") !== config.origin) throw new HttpError(403, "Request origin is not allowed.");
      if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") throw new HttpError(415, "Use application/json.");
    }
    if (path === "auth/start" && request.method === "POST") {
      const data = await body(request);
      return await beginEntraSignIn(config, auth, undefined, data.inviteCode, true);
    }
    if (path === "auth/resume" && request.method === "POST") {
      const data = await body(request);
      if (!isSessionKey(data.deviceKey)) throw new HttpError(400, "Invalid device key.");
      const cookie = await resumeSession(data.deviceKey, config, auth);
      return json({ resumed: true }, 200, { "Set-Cookie": cookie });
    }
    if (path === "auth/logout" && request.method === "POST") {
      const data = await body(request);
      await logout(request, config, auth, data.deviceKey, data.preparedKey);
      return json({ signedOut: true }, 200, { "Set-Cookie": sessionCookie(config, "", 0) });
    }
    const identity = await authenticate(request, config, auth);
    if (identity.sessionId) await consumeRateLimit(auth, `session:${identity.sessionId}`, 600, 10 * 60_000);
    // A second tab can replace the cookie after a form or confirmation was opened.
    if (path === "sync" || path === "todo-sync" || path.startsWith("household/")
      || path === "account/delete" || (request.method === "POST" && path.startsWith("households/"))) {
      if (request.headers.get("x-splitty-user") !== identity.userId
        || request.headers.get("x-splitty-household") !== identity.householdId) {
        throw new HttpError(409, "The signed-in household changed. Retry sync on this device.");
      }
    }
    if (path === "auth/device-key" && request.method === "POST") {
      const data = await body(request);
      return json({ deviceKey: await redeemDeviceKey(auth, identity, data.code) });
    }
    if (path === "households/prepare" && request.method === "POST") {
      return json({ deviceKey: householdSuccessor(request, config, identity.membershipId), source: identity.sessionId });
    }
    if (path === "me" && request.method === "GET") {
      const [account, names, joined] = await Promise.all([
        getAccountDetails(auth, identity),
        getHouseholdNames(auth, identity.householdId),
        otherMemberJoined(auth, identity)
      ]);
      return json({
        userId: identity.userId,
        householdId: identity.householdId,
        member: identity.member,
        ...account,
        ...(names ?? { nameA: "", nameB: "" }),
        otherMemberJoined: joined
      });
    }
    if (path === "households" && request.method === "GET") {
      return json(await listHouseholds(auth, config, identity));
    }
    // A session is bound to one household membership, so changing households issues a new device session.
    const continueIn = async (target: { householdId: string; member: "a" | "b" }, result: Record<string, unknown> = {}) => {
      const { cookie, deviceKey } = await createUserSession(config, auth, {
        userId: identity.userId,
        ...target,
        signInProvider: identity.signInProvider,
        displayName: identity.displayName,
        email: identity.email,
        pictureUrl: identity.pictureUrl
      }, {
        source: identity.sessionId,
        key: householdSuccessor(request, config, identity.membershipId),
        expiresAt: identity.sessionExpiresAt
      });
      return json({ ...result, userId: identity.userId, ...target, deviceKey }, 200, { "Set-Cookie": cookie });
    };
    if (["households/switch", "households/join", "households/create"].includes(path) && request.method === "POST") {
      const data = await body(request);
      if (data.source !== undefined && data.source !== identity.sessionId) {
        throw new HttpError(409, "The signed-in household changed. Retry sync on this device.");
      }
      const target = path === "households/switch" ? await switchHousehold(auth, identity, data.householdId)
        : path === "households/join" ? await joinHousehold(auth, identity, data.inviteCode)
          : await createAdditionalHousehold(auth, config, identity);
      return await continueIn(target);
    }
    if (path === "household/invitations" && request.method === "GET") {
      return json({ invitations: await listInvitations(auth, identity) });
    }
    if (path === "household/invitations" && request.method === "POST") {
      const created = await createInvitation(auth, identity);
      return json(created, 201);
    }
    if (path === "household/invitations/revoke" && request.method === "POST") {
      const data = await body(request);
      await revokeInvitation(auth, identity, data.id);
      return json({ revoked: true });
    }
    if (path === "household/member-name" && request.method === "POST") {
      const data = await body(request);
      await renameHouseholdMember(auth, identity, data.slot, data.name);
      return json({ renamed: true });
    }
    if ((path === "household/leave" || path === "household/delete") && request.method === "POST") {
      const { source } = await body(request);
      if (source !== undefined && source !== identity.sessionId) {
        throw new HttpError(409, "The signed-in household changed. Retry sync on this device.");
      }
      if (path === "household/leave") await leaveHousehold(auth, identity);
      else await deleteHousehold(auth, identity);
      const result = path === "household/leave" ? { left: true } : { deleted: true };
      // Accounts with another household continue there instead of signing out.
      const next = await remainingHousehold(auth, identity.userId);
      if (next) return await continueIn(next, { ...result, continued: true });
      await logout(request, config, auth);
      return json(result, 200, { "Set-Cookie": sessionCookie(config, "", 0) });
    }
    if (path === "household/remove-member" && request.method === "POST") {
      await removeOtherMember(auth, identity);
      return json({ removed: true });
    }
    if (path === "account/delete" && request.method === "POST") {
      await deleteAccount(auth, identity);
      await logout(request, config, auth);
      return json({ deletionScheduled: true }, 200, { "Set-Cookie": sessionCookie(config, "", 0) });
    }
    if (path === "household/insurance-todos") {
      if (request.method === "GET") return json(await insuranceTodoSetting(ledger, identity.householdId));
      const change = await body(request);
      if (!isInsuranceTodoSetting(change)) throw new HttpError(400, "Invalid insurance to-do setting.");
      return json(await insuranceTodoSetting(ledger, identity.householdId, change));
    }
    if (path === "sync") return await syncRequest(request, url, ledger, identity.householdId, validateEntry, expenseLedger);
    if (path === "todo-sync") return await syncRequest(request, url, ledger, identity.householdId, validateTodo, todoLedger);
    throw new HttpError(404, "Endpoint not found.");
  } catch (error) {
    if (error instanceof HttpError) return json(
      { error: error.message },
      error.status,
      error.retryAfterSeconds ? { "Retry-After": String(error.retryAfterSeconds) } : undefined
    );
    // Avoid logging financial payloads, cookies or member tokens.
    logError(`Splitty request failed (${error instanceof Error ? error.name : "unknown error"}).`);
    return json({ error: "The server could not complete this request. Your changes remain saved on your device. Retry shortly." }, 500);
  }
}

async function syncRequest<T extends VersionedRecord>(
  request: Request, url: URL, table: TableClient, household: string,
  validate: (value: unknown) => T, ledger: ReturnType<typeof createLedger<T>>
): Promise<Response> {
  if (request.method === "GET") {
    const raw = url.searchParams.get("since") ?? "0";
    if (!/^\d+$/.test(raw) || !Number.isSafeInteger(Number(raw))) throw new HttpError(400, "Invalid sync cursor.");
    return json(await ledger.readChanges(table, household, Number(raw)));
  }
  const data = await body(request);
  if (!Array.isArray(data.mutations) || data.mutations.length < 1 || data.mutations.length > 20) throw new HttpError(400, "Send between 1 and 20 changes.");
  let mutations;
  try { mutations = data.mutations.map((mutation) => validateChange(mutation, validate)); }
  catch (error) { throw new HttpError(400, error instanceof Error ? error.message : "Invalid changes."); }
  const results: MutationResult<T>[] = [], blocked = new Map<string, MutationResult<T>>();
  for (const mutation of mutations) {
    const previous = blocked.get(mutation.entry.id);
    const result: MutationResult<T> = previous?.status === "conflict"
      ? { ...previous, id: mutation.id }
      : await ledger.applyMutation(table, household, mutation);
    if (result.status === "conflict") blocked.set(mutation.entry.id, result);
    results.push(result);
  }
  return json(results);
}
