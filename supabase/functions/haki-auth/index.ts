// HAKI accounts: individual login with a second factor, central sessions and
// account management. Only HAKI's site calls it (x-haki-proxy); the session
// token it returns goes to an HttpOnly cookie there and never to the browser's JS.
import { Fail, ipKey, json, limit, newToken, readJson, requireProxy, requireSession, rpc, serve, sessionHash, sha256, TOKEN } from '../_shared/core.ts';
import { checkPassword, hashPassword, inviteHash, newCode, newTotpSecret, normalCode, passwordProblem, recoveryHash, seal, totpStep, unseal } from '../_shared/credenciales.ts';

const WRONG = 'Los datos no son correctos.';
const text = (value: unknown, max: number) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const uuid = (value: unknown) => {
  const id = text(value, 36);
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) throw new Fail(400, 'Cuenta no válida.');
  return id;
};
const challengeHash = (value: unknown) => {
  const token = text(value, 60);
  if (!TOKEN.test(token)) throw new Fail(401, 'El acceso expiró. Empieza de nuevo.');
  return sha256(`challenge:${token}`);
};
async function opened() {
  const token = newToken();
  return { token, hash: await sessionHash(token) };
}

async function login(request: Request, body: any) {
  const email = text(body.email, 160).toLowerCase();
  const password = typeof body.password === 'string' ? body.password.slice(0, 400) : '';
  const ip = await ipKey(request);
  await limit(`login-ip:${ip}`, 20, 900);
  if (!email || !password) throw new Fail(401, 'Correo o contraseña incorrectos.');
  const account = (await sha256(email)).slice(0, 24);
  await limit(`login-ip-cuenta:${ip}:${account}`, 5, 900);
  await limit(`login-cuenta:${account}`, 60, 3600);
  const found = await rpc('haki_login_lookup', { p_email: email });
  if (!(await checkPassword(password, found?.passwordHash))) throw new Fail(401, 'Correo o contraseña incorrectos.');
  const challenge = newToken();
  await rpc('haki_challenge_open', { p_id_hash: await sha256(`challenge:${challenge}`), p_account: found.id, p_kind: 'mfa', p_secret: null });
  return json({ mfa: true, challenge });
}

async function mfa(request: Request, body: any) {
  await limit(`mfa-ip:${await ipKey(request)}`, 30, 900);
  const id = await challengeHash(body.challenge);
  const data = await rpc('haki_challenge_try', { p_id_hash: id, p_kind: 'mfa' });
  if (!data) throw new Fail(401, 'El acceso expiró. Empieza de nuevo.', 'restart');
  await limit(`mfa-cuenta:${data.accountId}`, 20, 3600);
  const { token, hash } = await opened();
  const code = text(body.code, 40).replace(/\s/g, '');
  let ok = false;
  if (/^\d{6}$/.test(code)) {
    const step = await totpStep(await unseal(data.secret, data.accountId), code);
    if (!step) throw new Fail(401, 'El código no es correcto.');
    ok = await rpc('haki_mfa_accept', { p_id_hash: id, p_step: step, p_session: hash });
    if (!ok) throw new Fail(401, 'Ese código ya se usó. Espera el siguiente y empieza de nuevo.', 'restart');
  } else if (normalCode(code).length >= 12) {
    const codeHash = await recoveryHash(code, data.accountId);
    if (!(data.recovery || []).includes(codeHash)) throw new Fail(401, 'El código no es correcto.');
    ok = await rpc('haki_recovery_accept', { p_id_hash: id, p_code_hash: codeHash, p_session: hash });
  }
  if (!ok) throw new Fail(401, 'El código no es correcto.');
  return json({ ok: true, token, session: await rpc('haki_session_info', { p_session: hash }) });
}

async function enrollStart(request: Request, body: any) {
  await limit(`alta-ip:${await ipKey(request)}`, 10, 900);
  const invite = await rpc('haki_invite_lookup', { p_invite_hash: await inviteHash(text(body.invite, 60)) });
  if (!invite) throw new Fail(401, 'La invitación no es válida o ya venció.');
  const secret = newTotpSecret();
  const challenge = newToken();
  await rpc('haki_challenge_open', {
    p_id_hash: await sha256(`challenge:${challenge}`), p_account: invite.accountId, p_kind: 'alta', p_secret: await seal(secret, invite.accountId),
  });
  const label = encodeURIComponent(`HAKI Admin:${invite.email}`);
  return json({ challenge, email: invite.email, name: invite.name, secret, otpauth: `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent('HAKI Admin')}&digits=6&period=30` });
}

async function enrollConfirm(request: Request, body: any) {
  await limit(`alta-ip:${await ipKey(request)}`, 20, 900);
  const invite = await rpc('haki_invite_lookup', { p_invite_hash: await inviteHash(text(body.invite, 60)) });
  if (!invite) throw new Fail(401, 'La invitación no es válida o ya venció.');
  const problem = passwordProblem(body.password, invite.email);
  if (problem) throw new Fail(400, problem);
  const id = await challengeHash(body.challenge);
  const data = await rpc('haki_challenge_try', { p_id_hash: id, p_kind: 'alta' });
  if (!data || data.accountId !== invite.accountId) throw new Fail(401, 'El acceso expiró. Empieza de nuevo.', 'restart');
  const step = await totpStep(await unseal(data.secret, data.accountId), text(body.code, 10).replace(/\s/g, ''));
  if (!step) throw new Fail(401, 'El código no es correcto.');
  const codes = Array.from({ length: 8 }, () => newCode(3));
  const { token, hash } = await opened();
  const ok = await rpc('haki_enroll_confirm', {
    p_id_hash: id, p_password_hash: await hashPassword(body.password), p_secret: data.secret, p_step: step,
    p_recovery: await Promise.all(codes.map(c => recoveryHash(c, data.accountId))), p_session: hash,
  });
  if (!ok) throw new Fail(401, 'El acceso expiró. Empieza de nuevo.', 'restart');
  return json({ ok: true, token, recoveryCodes: codes, session: await rpc('haki_session_info', { p_session: hash }) });
}

async function reauth(session: string, body: any) {
  const data = await rpc('haki_reauth_lookup', { p_session: session });
  await limit(`reauth:${data.accountId}`, 10, 900);
  const step = await totpStep(await unseal(data.secret, data.accountId), text(body.code, 10).replace(/\s/g, ''));
  if (!step || !(await rpc('haki_reauth_accept', { p_session: session, p_step: step }))) throw new Fail(400, 'El código no es correcto o ya se usó. Espera el siguiente.');
  return json({ ok: true });
}

const permissions = (value: unknown) => (Array.isArray(value) ? value.filter(v => typeof v === 'string').slice(0, 40) : []);

serve('haki-auth', async request => {
  if (request.method !== 'POST' && request.method !== 'GET') throw new Fail(405, 'Método no permitido.');
  await requireProxy(request);
  const action = new URL(request.url).searchParams.get('mode') || '';
  if (request.method === 'GET') {
    if (action !== 'session') throw new Fail(404, 'Acción no reconocida.');
    return json({ session: await rpc('haki_session_info', { p_session: await requireSession(request) }) });
  }
  const body = await readJson(request, 8 * 1024);
  if (action === 'login') return login(request, body);
  if (action === 'mfa') return mfa(request, body);
  if (action === 'alta') return enrollStart(request, body);
  if (action === 'alta-confirmar') return enrollConfirm(request, body);
  if (action === 'logout') {
    const token = request.headers.get('x-haki-session') || '';
    if (TOKEN.test(token)) await rpc('haki_session_close', { p_session: await sessionHash(token) });
    return json({ ok: true });
  }

  const session = await requireSession(request);
  switch (action) {
    case 'reauth': return reauth(session, body);
    case 'password': {
      const info = await rpc('haki_session_info', { p_session: session });
      const problem = passwordProblem(body.password, info.email);
      if (problem) throw new Fail(400, problem);
      await rpc('haki_password_change', { p_session: session, p_password_hash: await hashPassword(body.password) });
      return json({ ok: true });
    }
    case 'accounts': return json({ accounts: await rpc('haki_accounts_list', { p_session: session }) });
    case 'account-create': {
      const invite = newCode(5);
      const created = await rpc('haki_account_create', {
        p_session: session, p_email: text(body.email, 160), p_name: text(body.name, 80), p_role: text(body.role, 20), p_permissions: permissions(body.permissions), p_invite_hash: await inviteHash(invite),
      });
      return json({ id: created.id, invite }, 201);
    }
    case 'account-update': {
      return json(await rpc('haki_account_update', {
        p_session: session, p_id: uuid(body.id), p_name: text(body.name, 80), p_role: text(body.role, 20), p_permissions: permissions(body.permissions), p_active: body.active === true,
      }));
    }
    case 'account-invite': {
      const invite = newCode(5);
      await rpc('haki_account_invite', { p_session: session, p_id: uuid(body.id), p_invite_hash: await inviteHash(invite) });
      return json({ invite });
    }
    case 'sessions-close': return json({ closed: await rpc('haki_account_sessions_close', { p_session: session, p_id: uuid(body.id) }) });
    case 'audit': return json({ entries: await rpc('haki_audit_list', { p_session: session, p_before: Number.isSafeInteger(body.before) ? body.before : null }) });
    case 'export': {
      const kind = text(body.kind, 30);
      if (!/^[a-z-]{3,30}$/.test(kind)) throw new Fail(400, 'Exportación no válida.');
      await rpc('haki_authorize_action', { p_session: session, p_permission: 'respaldo.exportar', p_reauth: true, p_action: 'respaldo.exportar', p_target: kind });
      return json({ ok: true });
    }
    default: throw new Fail(404, WRONG);
  }
});
