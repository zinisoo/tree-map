'use client';
import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';

const adminId = process.env.NEXT_PUBLIC_TREE_ADMIN_ID;
const extensions = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const field = 'rounded border border-stone-300 bg-white p-2';
const action = 'rounded bg-emerald-900 px-4 py-2 text-white disabled:opacity-50';
const hasPhoto = spot => Boolean(spot.image_url?.trim());

export default function AdminPage() {
  const [user, setUser] = useState(undefined);
  const [spots, setSpots] = useState(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const authorized = Boolean(adminId && user?.id === adminId);

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
    });
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!authorized) return;
    let active = true;
    async function load() {
      const all = [];
      for (let start = 0; ; start += 100) {
        const { data, error } = await supabase.from('tree_spots')
          .select('id,name,city,district,image_url').order('id').range(start, start + 99);
        if (!active) return;
        if (error) {
          setStatus('목록을 불러오지 못했어요. ' + error.message);
          return;
        }
        all.push(...data);
        if (data.length < 100) break;
      }
      setSpots(all);
    }
    load();
    return () => { active = false; };
  }, [authorized]);

  async function submit(event, operation) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    setBusy(true);
    setStatus('');
    try {
      await operation(new FormData(form), form);
    } catch (error) {
      setStatus(error.message);
    } finally {
      setBusy(false);
    }
  }

  async function login(fields) {
    const { error } = await supabase.auth.signInWithPassword({
      email: fields.get('email'), password: fields.get('password'),
    });
    if (error) throw error;
  }

  async function logout() {
    const { error } = await supabase.auth.signOut();
    if (error) setStatus(error.message);
    else {
      setSpots(null);
      setStatus('');
    }
  }

  async function upload(fields, form, spot) {
    const file = fields.get('photo');
    const extension = extensions[file?.type];
    if (!extension || !file.size || file.size > 5242880) {
      throw new Error('5MB 이하의 JPG, PNG, WebP 파일을 골라 주세요.');
    }
    const storage = supabase.storage.from('tree-admin-photos');
    const path = crypto.randomUUID() + '.' + extension;
    const { error: uploadError } = await storage.upload(path, file);
    if (uploadError) throw uploadError;

    const { data: { publicUrl } } = storage.getPublicUrl(path);
    const update = supabase.from('tree_spots').update({ image_url: publicUrl }).eq('id', spot.id);
    const { data, error } = await (spot.image_url === null
      ? update.is('image_url', null) : update.eq('image_url', spot.image_url))
      .select('id').maybeSingle();
    if (error) throw error;
    if (!data) throw new Error('저장되지 않았어요. 장소 정보나 권한을 확인하고 다시 시도해 주세요.');
    setSpots(current => current.map(item => item.id === spot.id ? { ...item, image_url: publicUrl } : item));
    form.reset();
    setStatus(spot.name + ' 사진을 저장했어요.');
  }

  const visible = (spots ?? []).filter(spot =>
    (spot.name ?? '').toLowerCase().includes(query.trim().toLowerCase()) &&
    (filter === 'all' || hasPhoto(spot) === (filter === 'with'))
  );
  return (
    <main className="min-h-screen bg-stone-100 p-5 text-stone-900">
      <div className="mx-auto max-w-5xl space-y-4">
        <header className="flex items-center justify-between gap-3">
          <h1 className="text-2xl font-bold">트리 지도 사진 관리</h1>
          {user && <button className={action} disabled={busy} onClick={logout}>로그아웃</button>}
        </header>
        {status && <p role="status" className="rounded bg-white p-3">{status}</p>}
        {!adminId ? <p>관리자 계정 설정이 필요해요.</p> : user === undefined ? <p>로그인 확인 중…</p> : !user ? (
          <form className="grid max-w-sm gap-3 rounded-xl bg-white p-5" onSubmit={event => submit(event, login)}>
            <label className="grid gap-1">이메일<input className={field} name="email" type="email" autoComplete="username" required /></label>
            <label className="grid gap-1">비밀번호<input className={field} name="password" type="password" autoComplete="current-password" required /></label>
            <button className={action} disabled={busy}>로그인</button>
          </form>
        ) : !authorized ? <p>관리자 권한이 없는 계정이에요.</p> : (
          <>
            <div className="flex flex-wrap items-end gap-3">
              <label className="grid gap-1">장소명 검색<input className={field} type="search" value={query} onChange={e => setQuery(e.target.value)} /></label>
              <label className="grid gap-1">사진 상태<select className={field} value={filter} onChange={e => setFilter(e.target.value)}>
                <option value="all">전체</option><option value="without">사진 없음</option><option value="with">사진 있음</option>
              </select></label>
              {spots && <p className="p-2 text-sm">{visible.length}곳 / 전체 {spots.length}곳</p>}
            </div>
            {!spots ? <p>{status ? '새로고침 후 다시 시도해 주세요.' : '장소를 불러오는 중…'}</p> : !visible.length ? <p>조건에 맞는 장소가 없어요.</p> : (
              <ul className="space-y-2">
                {visible.map(spot => (
                  <li key={spot.id} className="flex flex-wrap items-center gap-4 rounded-xl bg-white p-4">
                    {hasPhoto(spot) ? <img src={spot.image_url} alt={spot.name} loading="lazy" className="size-16 rounded object-cover" /> :
                      <span className="grid size-16 place-items-center rounded bg-stone-100 text-xs">사진 없음</span>}
                    <div className="min-w-28 flex-1"><p className="font-semibold">{spot.name}</p><p className="text-sm text-stone-600">{[spot.city, spot.district].filter(Boolean).join(' ')}</p></div>
                    <form className="flex flex-wrap items-center gap-2" onSubmit={event => submit(event, (fields, form) => upload(fields, form, spot))}>
                      <input className="max-w-full text-sm" name="photo" type="file" accept="image/jpeg,image/png,image/webp" aria-label={spot.name + ' 사진 선택'} required disabled={busy} />
                      <button className={action} disabled={busy}>{hasPhoto(spot) ? '사진 교체' : '사진 등록'}</button>
                    </form>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </main>
  );
}
