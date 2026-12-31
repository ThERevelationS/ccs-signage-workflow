// Fresh-login read test: does a NEW token as role 'user' see MarkupCategory rows?
declare const base44: any;
import fs from 'node:fs';
const creds = JSON.parse(fs.readFileSync('C:/Users/BrettHeinlein/.ccs-test-user.json', 'utf8'));
await base44.auth.loginViaEmailPassword(creds.email, creds.base44_password);
const me = await base44.auth.me();
const rows = await base44.entities.MarkupCategory.filter({}, null, 5);
const items = Array.isArray(rows) ? rows : (rows?.items ?? []);
console.log(JSON.stringify({ role_now: me.role, fresh_token_rows: items.length }));
