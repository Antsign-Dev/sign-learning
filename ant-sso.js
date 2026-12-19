/*!
 * ant-sso.js · ตัวเชื่อมแอพกับระบบผู้ใช้กลาง Ant-Learning (ใช้ร่วมกันทุกแอพ)
 *
 * ใส่ใน <head> ของแอพ เป็นสคริปต์แรก:
 *   <script src="https://antsign-dev.github.io/ant-learning/ant-sso.js" data-app="รหัสแอพ" charset="utf-8"></script>
 *
 * แบบที่ 1 · แอพใหม่ (ค่าเริ่มต้น data-gate="1")
 *   สคริปต์แสดงหน้าเข้าสู่ระบบของ Ant-Learning ทับแอพให้เอง แล้วปล่อยเข้าเมื่อมีสิทธิ์
 *   ในแอพใช้: AntSSO.ready(({ user, key }) => { ... })
 *
 * แบบที่ 2 · แอพที่มีหน้าล็อกอินของตัวเอง (data-gate="0")
 *   ไม่แสดงหน้าทับ แอพเรียกเอง:
 *     const r = await AntSSO.login(id, pin)  → { user, allowed, key, akey }   (ตรวจ user+PIN ที่ระบบกลาง)
 *     const r = await AntSSO.resume()        → เหมือนข้างบน ถ้าเข้าระบบที่หน้ารวมแอพไว้แล้ว / null ถ้ายังไม่เข้า
 *     AntSSO.logout()                        → ออกจากระบบทุกแอพ
 *
 * user = { code, nick, name, dept, pos, co, role, apps } · key = กุญแจเนื้อหาของแอพ · akey = กุญแจแอดมิน (เฉพาะแอดมิน)
 * แอพที่ยังไม่ได้ลงทะเบียน: เพิ่มที่หน้ารวมแอพ → จัดการผู้ใช้ → แท็บ "แอพ"
 */
(function () {
  const API_URL = 'https://script.google.com/macros/s/AKfycbzwk1lanUbQNfg8UviY2pQ5F7TC-V-XlqfGKqukJ5FBoVA443qnLVcm_ln5NnRsOwwA/exec'; // ← ใส่ URL /exec ของ Apps Script ระบบผู้ใช้กลาง (ที่เดียว ทุกแอพใช้ไฟล์นี้)
  const HUB_URL = 'https://antsign-dev.github.io/ant-learning/';
  const KEY = 'ant.sso';
  const me = document.currentScript;
  const APP = (me && me.dataset.app) || '';
  const GATE = !me || me.dataset.gate !== '0';
  const ls = {
    get() { try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); return s && s.exp > Date.now() ? s : null; } catch (e) { return null; } },
    set(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) {} },
    del() { try { localStorage.removeItem(KEY); } catch (e) {} }
  };
  async function call(a, body) {
    if (!API_URL) throw 'ระบบผู้ใช้กลางยังไม่เปิดใช้งาน (ยังไม่ได้ใส่ API_URL ใน ant-sso.js)';
    let j;
    try {
      const r = await fetch(API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(Object.assign({ a }, body)) });
      j = await r.json();
    } catch (e) { throw 'เชื่อมต่อระบบผู้ใช้กลางไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองใหม่'; }
    if (!j.ok) {
      if (String(j.error).startsWith('SESSION')) ls.del();
      throw String(j.error).replace(/^SESSION:\s*/, '');
    }
    return j;
  }
  const pack = j => ({ user: j.user, allowed: !!j.allowed, key: j.key || null, akey: j.akey || null, error: j.error || '' });
  const waiters = [];
  const S = window.AntSSO = {
    app: APP, hub: HUB_URL, enabled: !!API_URL, user: null, key: null, akey: null,
    session: () => ls.get(),
    async login(id, pin) {
      const j = await call('login', { u: id, p: pin, app: APP });
      ls.set({ t: j.token, exp: j.exp, user: j.user });
      return pack(j);
    },
    async resume() {
      const s = ls.get();
      if (!s) return null;
      let j;
      try { j = await call('verify', { t: s.t, app: APP }); }
      catch (e) { if (!ls.get()) return null; throw e; } // ถูกปิด/ลบ/หมดเวลา → ถือว่ายังไม่เข้าระบบ
      s.user = j.user; ls.set(s);
      return pack(j);
    },
    async logout(go) {
      const s = ls.get(); ls.del();
      if (s && API_URL) { try { await call('logout', { t: s.t }); } catch (e) {} }
      if (go) location.href = HUB_URL;
    },
    ready(fn) { if (S.user) fn({ user: S.user, key: S.key, akey: S.akey }); else waiters.push(fn); }
  };
  function done(r) {
    S.user = r.user; S.key = r.key; S.akey = r.akey;
    waiters.splice(0).forEach(fn => { try { fn({ user: r.user, key: r.key, akey: r.akey }); } catch (e) { console.error(e); } });
  }
  if (!GATE) return;

  /* ---------- หน้าเข้าสู่ระบบทับแอพ (สำหรับแอพใหม่) ---------- */
  const veil = document.createElement('div');
  veil.id = 'ant-sso';
  veil.setAttribute('style', 'position:fixed;inset:0;z-index:2147483647;display:grid;place-items:center;background:#fff;color:#0a0a0a;font:16px/1.5 system-ui,"Noto Sans Thai",sans-serif;padding:20px;overflow:auto');
  veil.innerHTML =
    '<form style="width:min(360px,100%);border:3px solid #0a0a0a;box-shadow:8px 8px 0 #1942ff;background:#fff">' +
    '<div style="background:#c6f221;border-bottom:3px solid #0a0a0a;padding:12px 16px"><div style="font:800 22px/1.1 system-ui">Ant-Learning</div><div style="font-size:13px">เข้าสู่ระบบด้วยรหัสพนักงานและ PIN ชุดเดียวกับทุกแอพ</div></div>' +
    '<div style="padding:16px;display:grid;gap:10px">' +
    '<label style="display:grid;gap:2px;font-size:13px;font-weight:600">รหัสพนักงาน<input name="u" autocomplete="username" required style="font:16px system-ui;height:44px;padding:0 10px;border:2px solid #0a0a0a"></label>' +
    '<label style="display:grid;gap:2px;font-size:13px;font-weight:600">PIN<input name="p" type="password" inputmode="numeric" autocomplete="current-password" required style="font:16px system-ui;height:44px;padding:0 10px;border:2px solid #0a0a0a"></label>' +
    '<button style="height:46px;border:3px solid #0a0a0a;background:#0a0a0a;color:#c6f221;font:700 16px system-ui;cursor:pointer">เข้าสู่ระบบ</button>' +
    '<div data-m style="min-height:1.5em;font-size:14px;font-weight:600;color:#b3140a"></div>' +
    '<a href="' + HUB_URL + '" style="font-size:13px;color:#1942ff">ไปหน้ารวมแอพ Ant-Learning</a></div></form>';
  const msg = t => { veil.querySelector('[data-m]').textContent = t; };
  const mount = () => { if (!veil.isConnected) (document.body || document.documentElement).appendChild(veil); };
  mount(); document.addEventListener('DOMContentLoaded', mount);
  function finish(r) {
    if (!r.allowed) { msg(r.error || ('บัญชี ' + r.user.code + ' ยังไม่มีสิทธิ์เปิดแอพนี้ ติดต่อแอดมิน')); return false; }
    veil.remove(); done(r); return true;
  }
  veil.querySelector('form').addEventListener('submit', async e => {
    e.preventDefault();
    const b = veil.querySelector('button'), f = e.target; b.disabled = true; msg('กำลังตรวจสอบ…');
    try { finish(await S.login(f.u.value, f.p.value)); } catch (err) { msg(String(err)); }
    b.disabled = false;
  });
  if (!APP) { msg('แอพนี้ยังไม่ได้ตั้งรหัสแอพ (data-app)'); return; }
  if (!API_URL) { msg('ระบบผู้ใช้กลางยังไม่เปิดใช้งาน'); return; }
  if (ls.get()) { msg('กำลังตรวจสิทธิ์…'); S.resume().then(r => { if (r) finish(r); else msg(''); }).catch(err => msg(String(err))); }
})();
