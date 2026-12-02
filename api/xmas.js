export const config = {
  runtime: 'edge',
};

// 圣诞月《点亮圣诞树》（xmas/）后端：只转发到 Supabase 的 RPC 函数，规则全在 supabase-xmas.sql
const SUPABASE_URL = 'https://ccepjmfhlanlwgowwxqu.supabase.co';
const SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImNjZXBqbWZobGFubHdnb3d3eHF1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE2MDc5NzksImV4cCI6MjA5NzE4Mzk3OX0.3X5JVXwqGJDDkDuQvc9rnM2CVP6x9O6PYMTTUnu9aXo';

function json(status, payload) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

async function rpc(fn, args) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(args),
  });
  const body = await res.json().catch(() => null);
  return { ok: res.ok, body };
}

const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const intOrNull = (v) => (Number.isInteger(Number(v)) && Number(v) > 0 ? Number(v) : null);
const intOrZero = (v) => (Number.isFinite(Number(v)) ? Math.max(0, Math.floor(Number(v))) : 0);

export default async function handler(req) {
  if (req.method !== 'POST') return json(405, { error: 'method' });
  const p = await req.json().catch(() => ({}));
  const id = str(p.id, 40);

  if (p.action === 'state') {
    const r = await rpc('xmas_state', {
      p_id: id,
      p_old_hunt_id: str(p.old_hunt_id, 40) || null,
    });
    return r.ok ? json(200, r.body) : json(502, { error: 'db' });
  }

  if (p.action === 'register') {
    const codename = str(p.codename, 12);
    const oldNo = intOrNull(p.old_hunt_no);
    if (id.length < 8 || (!codename && !oldNo)) return json(400, { error: 'input' });
    const r = await rpc('xmas_register', {
      p_id: id,
      p_codename: codename,
      p_from: str(p.from, 40) || null,
      p_old_hunt_no: oldNo,
    });
    return r.ok ? json(200, r.body) : json(502, { error: 'db' });
  }

  if (p.action === 'roster') {
    const r = await rpc('xmas_roster', {});
    return r.ok ? json(200, { roster: r.body || [] }) : json(502, { error: 'db' });
  }

  if (p.action === 'old_hunters') {
    const r = await rpc('xmas_old_hunters', {});
    return r.ok ? json(200, { hunters: r.body || [] }) : json(502, { error: 'db' });
  }

  if (p.action === 'recover') {
    const no = intOrNull(p.no);
    const codename = str(p.codename, 12);
    if (!no || !codename) return json(400, { error: 'input' });
    const r = await rpc('xmas_recover', { p_no: no, p_codename: codename });
    if (!r.ok) return json(502, { error: 'db' });
    return r.body && r.body.id ? json(200, { id: r.body.id }) : json(404, { error: 'notfound' });
  }

  if (p.action === 'apply_stall') {
    const nickname = str(p.nickname, 20);
    const wechat = str(p.wechat, 40);
    const daySlot = str(p.day_slot, 12);
    const category = str(p.category, 30);
    const intro = str(p.intro, 200);
    const validDays = ['12.19周六', '12.20周日', '两天都可'];
    if (!nickname || wechat.length < 2 || !validDays.includes(daySlot) || !category || !intro) {
      return json(400, { error: 'input' });
    }
    const r = await rpc('xmas_apply_stall', {
      p_id: id,
      p_nickname: nickname,
      p_wechat: wechat,
      p_day_slot: daySlot,
      p_category: category,
      p_intro: intro,
    });
    return r.ok ? json(200, r.body) : json(502, { error: 'db' });
  }

  // ---- 以下为店员后台接口 ----
  if (p.action === 'admin_overview') {
    const r = await rpc('xmas_admin_overview', { p_pwd: str(p.pwd, 64) });
    if (r.ok) return json(200, r.body);
    return json(String(r.body?.message).includes('bad_password') ? 403 : 502, { error: 'auth' });
  }

  if (p.action === 'admin_set_embers') {
    const r = await rpc('xmas_admin_set_embers', {
      p_pwd: str(p.pwd, 64),
      p_ornaments: intOrZero(p.ornaments),
      p_letters: intOrZero(p.letters),
      p_gifts: intOrZero(p.gifts),
      p_cards: intOrZero(p.cards),
      p_target: Math.max(10, intOrZero(p.target || 200)),
    });
    if (r.ok) return json(200, { embers: r.body });
    return json(String(r.body?.message).includes('bad_password') ? 403 : 502, { error: 'auth' });
  }

  if (p.action === 'admin_update_stall') {
    const stallId = intOrNull(p.stall_id);
    if (!stallId) return json(400, { error: 'input' });
    const status = ['pending', 'approved', 'rejected'].includes(p.status) ? p.status : null;
    const depositPaid = typeof p.deposit_paid === 'boolean' ? p.deposit_paid : null;
    const r = await rpc('xmas_admin_update_stall', {
      p_pwd: str(p.pwd, 64),
      p_stall_id: stallId,
      p_status: status,
      p_deposit_paid: depositPaid,
    });
    if (r.ok) return json(200, r.body);
    return json(String(r.body?.message).includes('bad_password') ? 403 : 502, { error: 'auth' });
  }

  if (p.action === 'admin_toggle_mulled') {
    const keeperNo = intOrNull(p.keeper_no);
    if (!keeperNo) return json(400, { error: 'input' });
    const r = await rpc('xmas_admin_toggle_mulled', {
      p_pwd: str(p.pwd, 64),
      p_keeper_no: keeperNo,
      p_claimed: !!p.claimed,
    });
    if (r.ok) return json(200, r.body);
    return json(String(r.body?.message).includes('bad_password') ? 403 : 502, { error: 'auth' });
  }

  return json(400, { error: 'action' });
}
