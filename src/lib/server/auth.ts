import type { Cookies } from '@sveltejs/kit';

export const SESSION_COOKIE = 'cpf_session';
export const ACCOUNTS_COOKIE = 'cpf_accounts';
export const DEMO_USER = 'admin';
export const DEMO_PASSWORD = '1234';

const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;
const ACCOUNTS_TTL_SECONDS = 60 * 60 * 24 * 365;

export type SessionUser = {
	username: string;
};

export type RegisteredAccount = {
	username: string;
	passwordHash: string;
	displayName: string;
	email: string;
	orgName: string;
	createdAt: string;
};

function sessionSecret() {
	return (
		(typeof process !== 'undefined' && (process.env.AUTH_SECRET || process.env.OPENROUTER_API_KEY)) ||
		'charity-peer-finder-demo'
	);
}

function toBase64Url(bytes: ArrayBuffer | Uint8Array) {
	const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
	let binary = '';
	for (const b of arr) binary += String.fromCharCode(b);
	return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(value: string) {
	const padded = value.replace(/-/g, '+').replace(/_/g, '/');
	const pad = padded.length % 4 === 0 ? '' : '='.repeat(4 - (padded.length % 4));
	const binary = atob(padded + pad);
	const out = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
	return out;
}

async function sign(payload: string) {
	const key = await crypto.subtle.importKey(
		'raw',
		new TextEncoder().encode(sessionSecret()),
		{ name: 'HMAC', hash: 'SHA-256' },
		false,
		['sign']
	);
	const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload));
	return toBase64Url(sig);
}

function timingSafeEqual(a: Uint8Array, b: Uint8Array) {
	if (a.length !== b.length) return false;
	let diff = 0;
	for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
	return diff === 0;
}

export async function hashPassword(password: string) {
	const data = new TextEncoder().encode(`${sessionSecret()}:${password}`);
	const digest = await crypto.subtle.digest('SHA-256', data);
	return toBase64Url(digest);
}

export function listAccounts(cookies: Cookies): RegisteredAccount[] {
	const raw = cookies.get(ACCOUNTS_COOKIE);
	if (!raw) return [];
	try {
		const parsed = JSON.parse(raw) as RegisteredAccount[];
		return Array.isArray(parsed) ? parsed : [];
	} catch {
		return [];
	}
}

export function saveAccounts(cookies: Cookies, accounts: RegisteredAccount[]) {
	cookies.set(ACCOUNTS_COOKIE, JSON.stringify(accounts), {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure: typeof process !== 'undefined' && process.env.NODE_ENV === 'production',
		maxAge: ACCOUNTS_TTL_SECONDS
	});
}

export async function verifyCredentials(cookies: Cookies, username: string, password: string) {
	if (username === DEMO_USER && password === DEMO_PASSWORD) return true;
	const hash = await hashPassword(password);
	return listAccounts(cookies).some((a) => a.username === username && a.passwordHash === hash);
}

export async function registerAccount(
	cookies: Cookies,
	input: {
		username: string;
		password: string;
		displayName?: string;
		email?: string;
		orgName?: string;
	}
): Promise<{ ok: true } | { ok: false; error: string }> {
	const username = input.username.trim().toLowerCase();
	const password = input.password;
	if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
		return { ok: false, error: 'Username must be 3–32 letters, numbers, . _ or -' };
	}
	if (password.length < 4) return { ok: false, error: 'Password must be at least 4 characters' };
	if (username === DEMO_USER) return { ok: false, error: 'That username is reserved' };

	const accounts = listAccounts(cookies);
	if (accounts.some((a) => a.username === username)) {
		return { ok: false, error: 'Username already registered' };
	}

	accounts.push({
		username,
		passwordHash: await hashPassword(password),
		displayName: (input.displayName || username).trim(),
		email: (input.email || '').trim(),
		orgName: (input.orgName || '').trim(),
		createdAt: new Date().toISOString()
	});
	saveAccounts(cookies, accounts);
	return { ok: true };
}

export async function createSessionToken(username: string) {
	const exp = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
	const payload = `${username}.${exp}`;
	return `${payload}.${await sign(payload)}`;
}

export async function readSessionToken(
	token: string | undefined,
	cookies?: Cookies
): Promise<SessionUser | null> {
	if (!token) return null;
	const parts = token.split('.');
	if (parts.length !== 3) return null;
	const [username, expRaw, sig] = parts;
	const payload = `${username}.${expRaw}`;
	const expected = await sign(payload);
	try {
		if (!timingSafeEqual(fromBase64Url(sig), fromBase64Url(expected))) return null;
	} catch {
		return null;
	}
	const exp = Number(expRaw);
	if (!Number.isFinite(exp) || exp * 1000 < Date.now()) return null;
	if (username === DEMO_USER) return { username };
	if (cookies && listAccounts(cookies).some((a) => a.username === username)) return { username };
	if (!cookies) return { username };
	return null;
}

export async function getSessionUser(cookies: Cookies): Promise<SessionUser | null> {
	return readSessionToken(cookies.get(SESSION_COOKIE), cookies);
}

export async function setSessionCookie(cookies: Cookies, username: string) {
	cookies.set(SESSION_COOKIE, await createSessionToken(username), {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure: typeof process !== 'undefined' && process.env.NODE_ENV === 'production',
		maxAge: SESSION_TTL_SECONDS
	});
}

export function clearSessionCookie(cookies: Cookies) {
	cookies.delete(SESSION_COOKIE, { path: '/' });
}

export function getAccountProfile(cookies: Cookies, username: string) {
	if (username === DEMO_USER) {
		return {
			username: DEMO_USER,
			displayName: 'Admin',
			email: '',
			orgName: 'Demo workspace',
			createdAt: null as string | null
		};
	}
	const account = listAccounts(cookies).find((a) => a.username === username);
	if (!account) return null;
	return {
		username: account.username,
		displayName: account.displayName,
		email: account.email,
		orgName: account.orgName,
		createdAt: account.createdAt
	};
}
