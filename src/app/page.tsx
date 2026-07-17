// src/app/page.tsx 전체 교체
"use client";

import { useSession, signIn, signOut } from "next-auth/react";
import { useState, useEffect, useCallback } from "react";
import { DEFAULT_CATEGORIES, DEFAULT_SUBCATEGORIES } from '@/config/classification-rules';

interface Item {
  id: number;
  title: string;
  url: string | null;
  domain: string | null;
  category: string | null;
  subcategory: string | null;
  file_id: string | null;
  file_status: 'available' | 'missing';
  created_at: string;
  tags: Tag[];
}

interface Tag { id: number; name: string; item_count?: number; auto_apply?: number }

interface Rule {
  id: number;
  kind: 'domain' | 'mime' | 'filename';
  pattern: string;
  category: string;
  subcategory: string | null;
  created_by: string;
  enabled: number;
}

interface Facets {
  categories: Array<{ value: string; count: number }>;
  subcategories: Array<{ category: string; value: string; count: number }>;
  kinds: { file: number; link: number; note: number };
  tags: Array<{ id: number; name: string; count: number }>;
}

export default function Home() {
  const { data: session, status } = useSession();
  const [url, setUrl] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [rules, setRules] = useState<Rule[]>([]);
  const [ruleKind, setRuleKind] = useState<Rule['kind']>('filename');
  const [rulePattern, setRulePattern] = useState("");
  const [ruleCategory, setRuleCategory] = useState("문서");
  const [ruleSubcategory, setRuleSubcategory] = useState("");
  const [rulesOpen, setRulesOpen] = useState(false);
  const [ruleSample, setRuleSample] = useState("");
  const [ruleTestResult, setRuleTestResult] = useState("");
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [subcategoryFilter, setSubcategoryFilter] = useState("");
  const [kindFilter, setKindFilter] = useState("");
  const [facets, setFacets] = useState<Facets>({ categories: [], subcategories: [], kinds: { file: 0, link: 0, note: 0 }, tags: [] });
  const [editingItem, setEditingItem] = useState<Item | null>(null);
  const [editCategory, setEditCategory] = useState("");
  const [editSubcategory, setEditSubcategory] = useState("");
  const [tags, setTags] = useState<Tag[]>([]);
  const [newTagName, setNewTagName] = useState("");
  const [editTagIds, setEditTagIds] = useState<number[]>([]);
  const [tagFilters, setTagFilters] = useState<number[]>([]);
  const [tagsOpen, setTagsOpen] = useState(false);

  const fetchItems = useCallback(async () => {
    const params = new URLSearchParams({ status: 'inbox' });
    if (search.trim()) params.set('q', search.trim());
    if (categoryFilter) params.set('category', categoryFilter);
    if (subcategoryFilter) params.set('subcategory', subcategoryFilter);
    if (kindFilter) params.set('kind', kindFilter);
    for (const tagId of tagFilters) params.append('tag', String(tagId));
    const res = await fetch(`/api/items?${params}`);
    const data = await res.json();
    if (data.success) {
      setItems(data.items);
      setFacets(data.facets);
    }
  }, [search, categoryFilter, subcategoryFilter, kindFilter, tagFilters]);

  const fetchRules = async () => {
    const response = await fetch('/api/rules');
    const data = await response.json();
    if (data.success) setRules(data.rules);
  };

  useEffect(() => {
    if (!session) return;
    let active = true;
    const load = async () => {
      try {
        await fetch('/api/items/sync', { method: 'POST' });
        const rulesResponse = await fetch('/api/rules');
        const rulesData = await rulesResponse.json();
        if (active && rulesData.success) setRules(rulesData.rules);
        const tagsResponse = await fetch('/api/tags');
        const tagsData = await tagsResponse.json();
        if (active && tagsData.success) setTags(tagsData.tags);
      } catch {
        if (active) setError('목록을 불러오지 못했습니다.');
      }
    };
    void load();
    return () => { active = false; };
  }, [session]);

  useEffect(() => {
    if (!session) return;
    const timer = window.setTimeout(() => { void fetchItems(); }, 200);
    return () => window.clearTimeout(timer);
  }, [session, fetchItems]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url && files.length === 0) return;
    setLoading(true);
    setError("");
    setNotice("");
    let savedCount = 0;

    try {
      // 파일별로 업로드와 DB 저장을 완료한 뒤 다음 파일을 처리합니다.
      for (const selectedFile of files) {
        let pendingFileId: string | null = null;
        try {
          const formData = new FormData();
          formData.append('file', selectedFile);
          const uploadRes = await fetch('/api/upload', { method: 'POST', body: formData });
          const uploadData = await uploadRes.json();
          if (!uploadRes.ok || !uploadData.success) throw new Error(uploadData.error || `${selectedFile.name} 업로드에 실패했습니다.`);
          pendingFileId = uploadData.fileId;

          const itemRes = await fetch('/api/items', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              type: 'note', title: selectedFile.name, file_id: pendingFileId, mime_type: uploadData.mimeType,
            }),
          });
          const itemData = await itemRes.json();
          if (!itemRes.ok || !itemData.success) throw new Error(itemData.error || `${selectedFile.name} 저장에 실패했습니다.`);
          pendingFileId = null;
          savedCount += 1;
        } catch (caught) {
          if (pendingFileId) {
            await fetch('/api/upload', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fileId: pendingFileId }) }).catch(() => undefined);
          }
          throw caught;
        }
      }

      // URL이 함께 입력된 경우 파일과 별도의 링크 항목으로 저장합니다.
      if (url) {
        const linkRes = await fetch('/api/items', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'link', url }),
        });
        const linkData = await linkRes.json();
        if (!linkRes.ok || !linkData.success) throw new Error(linkData.error || '링크 저장에 실패했습니다.');
        savedCount += 1;
      }

      setUrl("");
      setFiles([]);
      const fileInput = document.getElementById('file-upload') as HTMLInputElement;
      if (fileInput) fileInput.value = '';
      await fetchItems();
      setNotice(`${savedCount}개 항목을 저장했습니다.`);
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : '처리 중 오류가 발생했습니다.';
      setError(savedCount ? `${savedCount}개는 저장됐지만 이후 작업이 중단됐습니다. ${message}` : message);
      await fetchItems();
    } finally {
      setLoading(false);
    }
  };

  const handleSync = async () => {
    setSyncing(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch('/api/items/sync', { method: 'POST' });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || '동기화에 실패했습니다.');
      await fetchItems();
      setNotice(`${data.checked}개 파일 확인 완료 · 누락된 DB 항목 ${data.deleted}개 정리`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '동기화에 실패했습니다.');
    } finally {
      setSyncing(false);
    }
  };

  const handleDelete = async (item: Item) => {
    if (!window.confirm(`“${item.title}”을 삭제할까요?\n첨부파일도 Google Drive에서 함께 삭제됩니다.`)) return;
    setDeletingId(item.id);
    setError("");
    try {
      const response = await fetch(`/api/items/${item.id}`, { method: 'DELETE' });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || '삭제에 실패했습니다.');
      setItems((current) => current.filter((entry) => entry.id !== item.id));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '삭제에 실패했습니다.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleAddRule = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    const response = await fetch('/api/rules', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: ruleKind, pattern: rulePattern, category: ruleCategory, subcategory: ruleSubcategory }),
    });
    const data = await response.json();
    if (!response.ok || !data.success) return setRuleTestResult(data.error || '규칙 추가에 실패했습니다.');
    setRulePattern("");
    setRuleSubcategory("");
    await fetchRules();
  };

  const handleDeleteRule = async (id: number) => {
    if (!window.confirm('이 자동 분류 규칙을 삭제할까요?')) return;
    const response = await fetch(`/api/rules/${id}`, { method: 'DELETE' });
    if (response.ok) setRules((current) => current.filter((rule) => rule.id !== id));
  };

  const handleEditRule = async (rule: Rule) => {
    const pattern = window.prompt('매칭 조건을 수정하세요.', rule.pattern);
    if (pattern === null) return;
    const category = window.prompt('대분류를 수정하세요.', rule.category);
    if (category === null) return;
    const subcategory = window.prompt('소분류를 수정하세요. 비워둘 수 있습니다.', rule.subcategory || '');
    if (subcategory === null) return;
    const response = await fetch(`/api/rules/${rule.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pattern, category, subcategory, enabled: Boolean(rule.enabled) }),
    });
    if (response.ok) await fetchRules();
  };

  const handleToggleRule = async (rule: Rule) => {
    const response = await fetch(`/api/rules/${rule.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...rule, enabled: !rule.enabled }),
    });
    if (response.ok) await fetchRules();
  };

  const handleApplyRule = async (rule: Rule) => {
    if (!window.confirm('사용자가 직접 수정하지 않은 기존 항목에도 이 규칙을 적용할까요?')) return;
    const response = await fetch(`/api/rules/${rule.id}/apply`, { method: 'POST' });
    const data = await response.json();
    if (!response.ok || !data.success) return setError(data.error || '규칙 적용에 실패했습니다.');
    await fetchItems();
    setNotice(`기존 항목 ${data.updated}개에 규칙을 적용했습니다.`);
  };

  const handleTestRule = async () => {
    const response = await fetch('/api/rules/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: ruleKind, pattern: rulePattern, sample: ruleSample, category: ruleCategory, subcategory: ruleSubcategory }),
    });
    const data = await response.json();
    if (!response.ok) return setRuleTestResult(data.error || '테스트에 실패했습니다.');
    setRuleTestResult(data.matched ? `일치함 → ${ruleCategory}${ruleSubcategory ? ` / ${ruleSubcategory}` : ''}` : '이 조건에는 일치하지 않습니다.');
  };

  const handleEditClassification = (item: Item) => {
    setEditingItem(item);
    setEditCategory(item.category || '기타');
    setEditSubcategory(item.subcategory || '');
    setEditTagIds(item.tags.map((tag) => tag.id));
  };

  const handleSaveClassification = async () => {
    if (!editingItem) return;
    const response = await fetch(`/api/items/${editingItem.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ category: editCategory, subcategory: editSubcategory, tag_ids: editTagIds }),
    });
    const data = await response.json();
    if (!response.ok || !data.success) return setError(data.error || '분류 수정에 실패했습니다.');
    const item = editingItem;
    setEditingItem(null);
    if (window.confirm('앞으로 비슷한 항목에도 이 분류를 자동 적용할까요?')) {
      const kind: Rule['kind'] = item.file_id ? 'filename' : 'domain';
      const suggestedPattern = item.file_id
        ? item.title.replace(/\.[^.]+$/, '')
        : item.domain || '';
      const pattern = window.prompt(
        kind === 'filename' ? '파일명에서 반복해서 사용할 핵심 키워드를 입력하세요.' : '자동 적용할 도메인입니다.',
        suggestedPattern,
      );
      if (pattern?.trim()) {
        const ruleResponse = await fetch('/api/rules', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ kind, pattern, category: editCategory, subcategory: editSubcategory }),
        });
        if (ruleResponse.ok) await fetchRules();
      }
    }
    await fetchItems();
  };

  const handleCreateTag = async () => {
    if (!newTagName.trim()) return;
    const response = await fetch('/api/tags', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: newTagName }),
    });
    const data = await response.json();
    if (!response.ok || !data.success) return setError(data.error || '태그 생성에 실패했습니다.');
    setTags((current) => [...current, data.tag].sort((a, b) => a.name.localeCompare(b.name)));
    if (editingItem) setEditTagIds((current) => [...current, data.tag.id]);
    setNewTagName('');
  };

  const handleRenameTag = async (tag: Tag) => {
    const name = window.prompt('새 태그 이름을 입력하세요.', tag.name);
    if (!name?.trim()) return;
    const response = await fetch(`/api/tags/${tag.id}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, auto_apply: Boolean(tag.auto_apply) }),
    });
    const data = await response.json();
    if (!response.ok || !data.success) return setError(data.error || '태그 수정에 실패했습니다.');
    setTags((current) => current.map((entry) => entry.id === tag.id ? { ...entry, name: name.normalize('NFC').trim().replace(/^#/, '') } : entry));
    await fetchItems();
  };

  const handleToggleTagAutoApply = async (tag: Tag) => {
    const response = await fetch(`/api/tags/${tag.id}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: tag.name, auto_apply: !tag.auto_apply }),
    });
    if (response.ok) setTags((current) => current.map((entry) => entry.id === tag.id ? { ...entry, auto_apply: tag.auto_apply ? 0 : 1 } : entry));
  };

  const handleDeleteTag = async (tag: Tag) => {
    if (!window.confirm(`#${tag.name} 태그를 삭제할까요?\n${tag.item_count || 0}개 파일에서 태그 연결만 제거되며 파일은 삭제되지 않습니다.`)) return;
    const response = await fetch(`/api/tags/${tag.id}`, { method: 'DELETE' });
    if (!response.ok) return setError('태그 삭제에 실패했습니다.');
    setTags((current) => current.filter((entry) => entry.id !== tag.id));
    setTagFilters((current) => current.filter((id) => id !== tag.id));
    await fetchItems();
  };

  if (status === "loading") {
    return (
      <div className="grid min-h-screen place-items-center bg-[#f4f3ef] text-[#191919]">
        <div className="flex items-center gap-3 text-sm font-medium">
          <span className="h-2 w-2 animate-pulse rounded-full bg-[#ff5c35]" />
          Reindex를 여는 중
        </div>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="min-h-screen bg-[#f4f3ef] p-4 text-[#191919] sm:p-6">
        <div className="mx-auto flex min-h-[calc(100vh-2rem)] max-w-6xl flex-col overflow-hidden rounded-[28px] border border-black/10 bg-[#191919] text-white shadow-[0_24px_80px_rgba(0,0,0,0.14)] sm:min-h-[calc(100vh-3rem)]">
          <header className="flex items-center justify-between border-b border-white/10 px-6 py-5 sm:px-10">
            <span className="text-lg font-semibold tracking-[-0.03em]">Reindex</span>
            <span className="rounded-full border border-white/15 px-3 py-1 text-[11px] uppercase tracking-[0.18em] text-white/55">Private workspace</span>
          </header>
          <div className="grid flex-1 lg:grid-cols-[1.15fr_0.85fr]">
            <section className="flex flex-col justify-between p-7 sm:p-10 lg:p-14">
              <div className="max-w-2xl pt-8 lg:pt-16">
                <p className="mb-6 text-xs font-semibold uppercase tracking-[0.22em] text-[#ff7a59]">A shared place for what matters</p>
                <h1 className="text-[clamp(3.25rem,8vw,7.5rem)] font-semibold leading-[0.84] tracking-[-0.075em]">
                  Keep it.<br />Find it.
                </h1>
              </div>
              <p className="mt-16 max-w-md text-base leading-7 text-white/55">
                링크와 파일을 한곳에 모아두고, 필요할 때 바로 찾는 두 사람의 프라이빗 인박스.
              </p>
            </section>
            <section className="flex items-end border-t border-white/10 bg-[#242424] p-7 sm:p-10 lg:border-l lg:border-t-0 lg:p-14">
              <div className="w-full rounded-[24px] bg-[#f4f3ef] p-6 text-[#191919] sm:p-8">
                <div className="mb-12 flex h-12 w-12 items-center justify-center rounded-full bg-[#ff5c35] text-xl text-white">↗</div>
                <h2 className="text-2xl font-semibold tracking-[-0.04em]">워크스페이스 열기</h2>
                <p className="mt-2 text-sm leading-6 text-black/50">허용된 Google 계정으로만 입장할 수 있어요.</p>
                <button
                  onClick={() => signIn('google')}
                  className="mt-8 flex w-full items-center justify-between rounded-full bg-[#191919] px-5 py-3.5 text-sm font-semibold text-white transition hover:bg-[#ff5c35] focus:outline-none focus:ring-2 focus:ring-[#ff5c35] focus:ring-offset-2"
                >
                  Google로 계속하기 <span aria-hidden="true">→</span>
                </button>
              </div>
            </section>
          </div>
        </div>
      </div>
    );
  }

  return (
    <main className="min-h-screen bg-[#f4f3ef] text-[#191919]">
      <header className="sticky top-0 z-20 border-b border-black/10 bg-[#f4f3ef]/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4 sm:px-8">
          <div className="flex items-center gap-7">
            <span className="text-lg font-semibold tracking-[-0.04em]">Reindex</span>
            <span className="hidden text-xs font-medium uppercase tracking-[0.16em] text-black/35 sm:block">Shared inbox</span>
          </div>
          <div className="flex items-center gap-3">
            <div className="hidden text-right sm:block">
              <p className="max-w-48 truncate text-xs font-medium">{session.user?.name || 'Member'}</p>
              <p className="max-w-48 truncate text-[11px] text-black/40">{session.user?.email}</p>
            </div>
            <button
              type="button"
              onClick={() => setRulesOpen(true)}
              className="rounded-full border border-black/15 px-4 py-2 text-xs font-semibold transition hover:border-black hover:bg-black hover:text-white"
            >
              분류 설정
            </button>
            <button
              type="button"
              onClick={() => setTagsOpen(true)}
              className="rounded-full border border-black/15 px-4 py-2 text-xs font-semibold transition hover:border-black hover:bg-black hover:text-white"
            >
              태그 설정
            </button>
            <button
              onClick={() => signOut()}
              className="rounded-full border border-black/15 px-4 py-2 text-xs font-semibold transition hover:border-black hover:bg-black hover:text-white"
            >
              로그아웃
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-6xl px-5 pb-20 pt-10 sm:px-8 sm:pt-16">
        <section className="grid gap-8 lg:grid-cols-[0.78fr_1.22fr] lg:gap-16">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-black/40">
              <span className="h-2 w-2 rounded-full bg-[#ff5c35]" /> Live workspace
            </div>
            <h1 className="mt-5 text-5xl font-semibold leading-none tracking-[-0.065em] sm:text-7xl">Inbox<span className="text-[#ff5c35]">.</span></h1>
            <p className="mt-5 max-w-sm text-sm leading-6 text-black/50">
              흩어진 링크와 파일을 놓치지 않도록.<br className="hidden sm:block" /> 지금 저장하고, 나중에 꺼내보세요.
            </p>
          </div>

          <form onSubmit={handleSave} className="rounded-[28px] bg-[#191919] p-5 text-white shadow-[0_18px_60px_rgba(0,0,0,0.12)] sm:p-7">
            <div className="mb-6 flex items-center justify-between">
              <div>
                <p className="text-sm font-semibold">새 항목 저장</p>
                <p className="mt-1 text-xs text-white/40">링크, 파일 또는 둘 다 추가할 수 있어요.</p>
              </div>
              <span className="text-2xl text-[#ff7a59]">＋</span>
            </div>
            <label htmlFor="url-input" className="sr-only">저장할 링크</label>
            <input
              id="url-input"
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https:// 붙여넣기"
              className="w-full border-b border-white/15 bg-transparent px-0 py-4 text-lg tracking-[-0.02em] text-white outline-none placeholder:text-white/25 focus:border-[#ff5c35]"
            />
            <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 flex-wrap gap-2">
                <label className="group flex min-w-0 cursor-pointer items-center gap-3 rounded-full border border-white/15 px-4 py-2.5 transition hover:border-white/35 hover:bg-white/5">
                  <span className="text-base text-[#ff7a59]" aria-hidden="true">↥</span>
                  <span className="max-w-52 truncate text-xs text-white/60">{files.length ? `${files.length}개 선택 · ${files.map((entry) => entry.name).join(', ')}` : '파일 여러 개 선택 · 각 25MB'}</span>
                  <input
                    id="file-upload"
                    type="file"
                    multiple
                    onChange={(e) => {
                      const selected = Array.from(e.target.files || []);
                      const totalSize = selected.reduce((sum, entry) => sum + entry.size, 0);
                      if (selected.length > 10) {
                        setError('한 번에 최대 10개 파일까지 선택할 수 있습니다.');
                        e.target.value = '';
                        return setFiles([]);
                      }
                      if (selected.some((entry) => entry.size > 25 * 1024 * 1024) || totalSize > 100 * 1024 * 1024) {
                        setError('파일당 25MB, 전체 100MB 이내로 선택해 주세요.');
                        e.target.value = '';
                        return setFiles([]);
                      }
                      setError('');
                      setFiles(selected);
                    }}
                    className="sr-only"
                  />
                </label>
              </div>
              <button
                type="submit"
                disabled={loading || (!url && files.length === 0)}
                className="rounded-full bg-[#ff5c35] px-6 py-3 text-sm font-semibold text-white transition hover:bg-[#ff7655] disabled:cursor-not-allowed disabled:bg-white/10 disabled:text-white/30"
              >
                {loading ? '저장하는 중…' : '인박스에 저장 →'}
              </button>
            </div>
          </form>
        </section>

        {error && (
          <p role="alert" className="mt-6 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>
        )}
        {notice && (
          <p role="status" className="mt-6 rounded-2xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800">{notice}</p>
        )}

        <section className="mt-16 sm:mt-24">
          <div className="mb-10 rounded-[24px] border border-black/10 bg-white/55 p-4 sm:p-5">
            <div className="relative">
              <label htmlFor="inbox-search" className="sr-only">파일과 링크 검색</label>
              <input id="inbox-search" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="파일명, 링크, 내용 검색" className="w-full rounded-2xl border border-black/10 bg-white px-5 py-4 pr-12 text-sm outline-none focus:border-black" />
              <span className="pointer-events-none absolute right-5 top-1/2 -translate-y-1/2 text-black/30">⌕</span>
            </div>
            <div className="mt-4 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="mr-1 text-[11px] font-semibold uppercase tracking-wider text-black/35">분류</span>
                <button type="button" onClick={() => { setCategoryFilter(''); setSubcategoryFilter(''); }} className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${!categoryFilter ? 'bg-black text-white' : 'border border-black/10 bg-white hover:border-black'}`}>전체</button>
                {facets.categories.map((facet) => (
                  <button key={facet.value} type="button" onClick={() => { setCategoryFilter(facet.value); setSubcategoryFilter(''); }} className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${categoryFilter === facet.value ? 'bg-[#ff5c35] text-white' : 'border border-black/10 bg-white hover:border-black'}`}>{facet.value} <span className="opacity-55">{facet.count}</span></button>
                ))}
              </div>
              {categoryFilter && facets.subcategories.some((facet) => facet.category === categoryFilter) && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="mr-1 text-[11px] font-semibold uppercase tracking-wider text-black/35">소분류</span>
                  <button type="button" onClick={() => setSubcategoryFilter('')} className={`rounded-full px-3 py-1.5 text-xs font-semibold ${!subcategoryFilter ? 'bg-black text-white' : 'border border-black/10 bg-white'}`}>전체</button>
                  {facets.subcategories.filter((facet) => facet.category === categoryFilter).map((facet) => (
                    <button key={facet.value} type="button" onClick={() => setSubcategoryFilter(facet.value)} className={`rounded-full px-3 py-1.5 text-xs font-semibold ${subcategoryFilter === facet.value ? 'bg-[#ff5c35] text-white' : 'border border-black/10 bg-white'}`}>{facet.value} <span className="opacity-55">{facet.count}</span></button>
                  ))}
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <span className="mr-1 text-[11px] font-semibold uppercase tracking-wider text-black/35">유형</span>
                {[['', '전체', items.length], ['file', 'FILE', facets.kinds.file], ['link', 'LINK', facets.kinds.link], ['note', '메모', facets.kinds.note]].map(([value, label, count]) => (
                  <button key={String(label)} type="button" onClick={() => setKindFilter(String(value))} className={`rounded-full px-3 py-1.5 text-xs font-semibold ${kindFilter === value ? 'bg-black text-white' : 'border border-black/10 bg-white'}`}>{label} <span className="opacity-55">{count}</span></button>
                ))}
                {(search || categoryFilter || subcategoryFilter || kindFilter || tagFilters.length > 0) && <button type="button" onClick={() => { setSearch(''); setCategoryFilter(''); setSubcategoryFilter(''); setKindFilter(''); setTagFilters([]); }} className="ml-auto text-xs font-semibold text-red-500 hover:underline">필터 초기화</button>}
              </div>
              {facets.tags.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="mr-1 text-[11px] font-semibold uppercase tracking-wider text-black/35">태그</span>
                  {facets.tags.map((tag) => {
                    const selected = tagFilters.includes(tag.id);
                    return <button key={tag.id} type="button" onClick={() => setTagFilters((current) => selected ? current.filter((id) => id !== tag.id) : [...current, tag.id])} className={`rounded-full px-3 py-1.5 text-xs font-semibold ${selected ? 'bg-[#ff5c35] text-white' : 'border border-black/10 bg-white'}`}>#{tag.name} <span className="opacity-55">{tag.count}</span></button>;
                  })}
                </div>
              )}
            </div>
          </div>
          <div className="mb-5 flex items-end justify-between border-b border-black/10 pb-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-black/35">Collected</p>
              <h2 className="mt-1 text-2xl font-semibold tracking-[-0.04em]">{search || categoryFilter || subcategoryFilter || kindFilter || tagFilters.length ? '검색 결과' : '최근 저장한 항목'}</h2>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleSync}
                disabled={syncing}
                className="rounded-full border border-black/15 px-3 py-1.5 text-xs font-semibold transition hover:border-black hover:bg-black hover:text-white disabled:opacity-40"
              >
                {syncing ? '확인 중…' : 'Drive 동기화'}
              </button>
              <span className="rounded-full bg-black px-3 py-1 text-xs font-semibold text-white">{items.length}</span>
            </div>
          </div>

          {items.length === 0 ? (
            <div className="grid min-h-64 place-items-center rounded-[24px] border border-dashed border-black/20 bg-white/40 text-center">
              <div>
                <p className="text-3xl">＋</p>
                <p className="mt-3 text-sm font-semibold">아직 인박스가 비어 있어요</p>
                <p className="mt-1 text-xs text-black/40">첫 링크나 파일을 위에서 저장해보세요.</p>
              </div>
            </div>
          ) : (
            <div className="divide-y divide-black/10">
              {items.map((item, index) => (
                <article key={item.id} className="group grid gap-4 py-6 sm:grid-cols-[3rem_1fr_auto] sm:items-center">
                  <span className="hidden font-mono text-xs text-black/25 sm:block">{String(index + 1).padStart(2, '0')}</span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      {item.category && <span className="rounded-full bg-[#fce8f3] px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-[#9f1f63]">{item.category}</span>}
                      {item.subcategory && <span className="rounded-full bg-[#eeeae2] px-2 py-1 text-[10px] font-bold tracking-wider text-black/60">{item.subcategory}</span>}
                      {item.file_id && <span className="rounded-full bg-[#dff6c2] px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-[#31520b]">File</span>}
                      {item.file_id && item.file_status === 'missing' && <span className="rounded-full bg-red-100 px-2 py-1 text-[10px] font-bold text-red-700">Drive에 없음</span>}
                      {item.url && <span className="rounded-full bg-[#dce9ff] px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-[#194b96]">Link</span>}
                      {item.tags.map((tag) => <span key={tag.id} className="rounded-full border border-black/10 bg-white px-2 py-1 text-[10px] font-semibold text-black/55">#{tag.name}</span>)}
                    </div>
                    <h3 className="mt-2 truncate text-lg font-semibold tracking-[-0.025em] transition group-hover:text-[#ff5c35]">{item.title}</h3>
                    {item.url && (
                      <a href={item.url} target="_blank" rel="noreferrer" className="mt-1 block truncate text-xs text-black/40 hover:text-black hover:underline">
                        {item.url}
                      </a>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-5 sm:justify-end">
                    <div className="text-left sm:text-right">
                      <p className="text-xs font-medium text-black/55">{item.domain || (item.file_id ? 'Google Drive' : 'Note')}</p>
                      <time className="mt-1 block text-[11px] text-black/30">{new Date(item.created_at).toLocaleDateString('ko-KR', { month: 'short', day: 'numeric' })}</time>
                    </div>
                    <div className="flex items-center gap-2">
                      <button type="button" onClick={() => handleEditClassification(item)} title="분류 수정" className="rounded-full border border-black/15 px-3 py-2 text-[11px] font-semibold text-black/50 transition hover:border-black hover:text-black">분류 수정</button>
                      {item.file_id && item.file_status !== 'missing' && (
                        <a
                          href={`/api/files/${encodeURIComponent(item.file_id)}`}
                          aria-label={`${item.title} 다운로드`}
                          title="다운로드"
                          className="grid h-10 w-10 place-items-center rounded-full border border-black/15 text-sm transition hover:border-black hover:bg-black hover:text-white"
                        >↓</a>
                      )}
                      {item.url && (
                        <a href={item.url} target="_blank" rel="noreferrer" aria-label={`${item.title} 열기`} title="링크 열기" className="grid h-10 w-10 place-items-center rounded-full border border-black/15 text-sm transition hover:border-black hover:bg-black hover:text-white">↗</a>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDelete(item)}
                        disabled={deletingId === item.id}
                        aria-label={`${item.title} 삭제`}
                        title="삭제"
                        className="grid h-10 w-10 place-items-center rounded-full border border-black/15 text-sm text-black/45 transition hover:border-red-500 hover:bg-red-500 hover:text-white disabled:opacity-30"
                      >{deletingId === item.id ? '…' : '×'}</button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
      {tagsOpen && (
        <div role="dialog" aria-modal="true" aria-label="태그 설정" className="fixed inset-0 z-50 grid place-items-center bg-black/45 p-4 backdrop-blur-sm">
          <div className="max-h-[80vh] w-full max-w-xl overflow-y-auto rounded-[28px] bg-[#f4f3ef] p-6 shadow-2xl">
            <div className="flex items-start justify-between"><div><h2 className="text-xl font-semibold tracking-[-0.04em]">공동 태그 관리</h2><p className="mt-1 text-xs text-black/40">A와 B가 함께 사용하는 태그입니다.</p></div><button type="button" onClick={() => setTagsOpen(false)} aria-label="닫기" className="grid h-9 w-9 place-items-center rounded-full border border-black/15 hover:bg-black hover:text-white">×</button></div>
            <div className="mt-5 flex gap-2"><input value={newTagName} onChange={(e) => setNewTagName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void handleCreateTag(); } }} placeholder="새 태그 이름" maxLength={40} className="min-w-0 flex-1 rounded-xl border border-black/10 bg-white px-4 py-3 text-sm outline-none focus:border-black" /><button type="button" onClick={handleCreateTag} className="rounded-xl bg-black px-4 py-3 text-xs font-semibold text-white hover:bg-[#ff5c35]">태그 추가</button></div>
            <div className="mt-6 divide-y divide-black/10">
              {tags.length === 0 && <p className="py-8 text-center text-xs text-black/35">아직 만든 태그가 없습니다.</p>}
              {tags.map((tag) => (
                <div key={tag.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
                  <div><p className="text-sm font-semibold">#{tag.name}</p><p className="mt-1 text-[11px] text-black/35">연결된 파일 {tag.item_count || 0}개</p></div>
                  <div className="flex items-center gap-3 text-xs">
                    <button type="button" onClick={() => handleToggleTagAutoApply(tag)} className={`rounded-full px-3 py-1.5 font-semibold ${tag.auto_apply ? 'bg-green-100 text-green-700' : 'bg-black/10 text-black/45'}`}>{tag.auto_apply ? '파일명 자동 적용' : '수동 적용'}</button>
                    <button type="button" onClick={() => handleRenameTag(tag)} className="text-black/45 hover:underline">이름 수정</button>
                    <button type="button" onClick={() => handleDeleteTag(tag)} className="text-red-500 hover:underline">삭제</button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
      {editingItem && (
        <div role="dialog" aria-modal="true" aria-label="분류 수정" className="fixed inset-0 z-50 grid place-items-center bg-black/45 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-[28px] bg-[#f4f3ef] p-6 shadow-2xl">
            <div className="flex items-start justify-between">
              <div className="min-w-0"><h2 className="text-xl font-semibold tracking-[-0.04em]">분류 수정</h2><p className="mt-1 truncate text-xs text-black/40">{editingItem.title}</p></div>
              <button type="button" onClick={() => setEditingItem(null)} aria-label="닫기" className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-black/15 hover:bg-black hover:text-white">×</button>
            </div>
            <label className="mt-6 block text-xs font-semibold text-black/50" htmlFor="edit-category">대분류</label>
            <select id="edit-category" value={editCategory} onChange={(e) => { setEditCategory(e.target.value); setEditSubcategory(''); }} className="mt-2 w-full rounded-xl border border-black/10 bg-white px-4 py-3 text-sm outline-none focus:border-black">
              {Array.from(new Set([...DEFAULT_CATEGORIES, ...facets.categories.map((facet) => facet.value), ...rules.map((rule) => rule.category)])).map((option) => <option key={option} value={option}>{option}</option>)}
            </select>
            <label className="mt-4 block text-xs font-semibold text-black/50" htmlFor="edit-subcategory">소분류</label>
            <select id="edit-subcategory" value={editSubcategory} onChange={(e) => setEditSubcategory(e.target.value)} className="mt-2 w-full rounded-xl border border-black/10 bg-white px-4 py-3 text-sm outline-none focus:border-black">
              <option value="">소분류 없음</option>
              {Array.from(new Set([
                ...(DEFAULT_SUBCATEGORIES[editCategory] || []),
                ...facets.subcategories.filter((facet) => facet.category === editCategory).map((facet) => facet.value),
                ...rules.filter((rule) => rule.category === editCategory && rule.subcategory).map((rule) => rule.subcategory as string),
              ])).map((option) => <option key={option} value={option}>{option}</option>)}
            </select>
            <div className="mt-5 flex items-center justify-between"><p className="text-xs font-semibold text-black/50">태그 <span className="font-normal text-black/35">여러 개 선택 가능</span></p><span className="text-[11px] text-black/35">{editTagIds.length}개 선택</span></div>
            <div className="mt-2 flex max-h-32 flex-wrap gap-2 overflow-y-auto rounded-xl border border-black/10 bg-white p-3">
              {tags.length === 0 && <span className="text-xs text-black/35">아직 만든 태그가 없습니다.</span>}
              {tags.map((tag) => {
                const selected = editTagIds.includes(tag.id);
                return <button key={tag.id} type="button" onClick={() => setEditTagIds((current) => selected ? current.filter((id) => id !== tag.id) : [...current, tag.id])} className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${selected ? 'bg-[#ff5c35] text-white' : 'border border-black/10 bg-[#f4f3ef] text-black/55'}`}>#{tag.name}</button>;
              })}
            </div>
            <div className="mt-2 flex gap-2"><input value={newTagName} onChange={(e) => setNewTagName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void handleCreateTag(); } }} placeholder="새 태그 이름" maxLength={40} className="min-w-0 flex-1 rounded-xl border border-black/10 bg-white px-3 py-2.5 text-xs outline-none focus:border-black" /><button type="button" onClick={handleCreateTag} className="rounded-xl border border-black/15 px-3 py-2.5 text-xs font-semibold hover:bg-black hover:text-white">추가</button></div>
            <div className="mt-6 flex justify-end gap-2"><button type="button" onClick={() => setEditingItem(null)} className="rounded-full border border-black/15 px-4 py-2.5 text-xs font-semibold">취소</button><button type="button" onClick={handleSaveClassification} className="rounded-full bg-black px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#ff5c35]">저장</button></div>
          </div>
        </div>
      )}
      {rulesOpen && (
        <div role="dialog" aria-modal="true" aria-label="공동 자동 분류 규칙" className="fixed inset-0 z-50 grid place-items-center bg-black/45 p-4 backdrop-blur-sm">
          <div className="max-h-[85vh] w-full max-w-4xl overflow-y-auto rounded-[28px] bg-[#f4f3ef] p-5 shadow-2xl sm:p-7">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-xl font-semibold tracking-[-0.04em]">공동 자동 분류 규칙</h2>
                <p className="mt-1 text-xs text-black/40">A와 B가 함께 관리하는 예외 규칙입니다.</p>
              </div>
              <button type="button" onClick={() => setRulesOpen(false)} aria-label="닫기" className="grid h-9 w-9 place-items-center rounded-full border border-black/15 hover:bg-black hover:text-white">×</button>
            </div>
            <form onSubmit={handleAddRule} className="mt-6 rounded-2xl border border-black/10 bg-white p-4">
              <p className="mb-3 text-xs font-semibold text-black/45">새 규칙 만들기</p>
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <select value={ruleKind} onChange={(e) => { setRuleKind(e.target.value as Rule['kind']); setRuleTestResult(''); }} className="rounded-xl border border-black/10 bg-[#f4f3ef] px-3 py-2.5 text-xs"><option value="filename">파일 이름</option><option value="domain">웹사이트 주소</option><option value="mime">파일 형식</option></select>
                <span>에</span>
                <input value={rulePattern} onChange={(e) => { setRulePattern(e.target.value); setRuleTestResult(''); }} required placeholder={ruleKind === 'domain' ? 'figma.com' : ruleKind === 'mime' ? 'application/pdf' : '수강'} className="min-w-36 flex-1 rounded-xl border border-black/10 bg-[#f4f3ef] px-3 py-2.5 text-xs" />
                <span>{ruleKind === 'domain' ? '가 사용되면' : '이 포함되면'}</span>
                <input value={ruleCategory} onChange={(e) => setRuleCategory(e.target.value)} required placeholder="대분류" className="w-28 rounded-xl border border-black/10 bg-[#f4f3ef] px-3 py-2.5 text-xs" />
                <span>/</span>
                <input value={ruleSubcategory} onChange={(e) => setRuleSubcategory(e.target.value)} placeholder="소분류" className="w-32 rounded-xl border border-black/10 bg-[#f4f3ef] px-3 py-2.5 text-xs" />
                <span>로 분류</span>
                <button className="rounded-xl bg-black px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#ff5c35]">저장</button>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-black/10 pt-3">
                <input value={ruleSample} onChange={(e) => setRuleSample(e.target.value)} placeholder={ruleKind === 'filename' ? '예: 2026_수강신청서.pdf' : ruleKind === 'domain' ? '예: www.figma.com' : '예: application/pdf'} className="min-w-56 flex-1 rounded-xl border border-black/10 bg-white px-3 py-2 text-xs" />
                <button type="button" onClick={handleTestRule} className="rounded-xl border border-black/15 px-3 py-2 text-xs font-semibold hover:bg-black hover:text-white">규칙 테스트</button>
                {ruleTestResult && <span className="text-xs font-semibold text-[#ff5c35]">{ruleTestResult}</span>}
              </div>
            </form>
            <div className="mt-6 divide-y divide-black/10">
              {rules.length === 0 && <p className="py-8 text-center text-xs text-black/35">아직 공동 규칙이 없습니다.</p>}
              {rules.map((rule) => (
                <div key={rule.id} className={`flex flex-wrap items-center justify-between gap-3 py-4 text-xs ${rule.enabled ? '' : 'opacity-45'}`}>
                  <div className="flex min-w-0 items-center gap-2">
                    <button type="button" onClick={() => handleToggleRule(rule)} className={`rounded-full px-2 py-1 font-bold ${rule.enabled ? 'bg-green-100 text-green-700' : 'bg-black/10 text-black/45'}`}>{rule.enabled ? '사용 중' : '꺼짐'}</button>
                    <span>{rule.kind === 'filename' ? '파일 이름' : rule.kind === 'domain' ? '웹사이트 주소' : '파일 형식'}에</span>
                    <strong className="truncate">“{rule.pattern}”</strong>
                    <span>{rule.kind === 'domain' ? '가 사용되면' : '이 포함되면'}</span>
                    <strong>{rule.category}{rule.subcategory ? ` / ${rule.subcategory}` : ''}</strong><span>로 분류</span>
                  </div>
                  <div className="flex gap-3"><button type="button" onClick={() => handleApplyRule(rule)} className="text-black/45 hover:underline">기존 항목에 적용</button><button type="button" onClick={() => handleEditRule(rule)} className="text-black/45 hover:underline">수정</button><button type="button" onClick={() => handleDeleteRule(rule.id)} className="text-red-500 hover:underline">삭제</button></div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
