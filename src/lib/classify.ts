import db from '@/lib/db';
import {
  DEFAULT_DOCUMENT_SUBCATEGORIES,
  DEFAULT_DOMAIN_CATEGORIES,
  DEFAULT_MIME_CATEGORIES,
  DEFAULT_SPREADSHEET_SUBCATEGORIES,
} from '@/config/classification-rules';

interface ClassificationRule {
  kind: 'domain' | 'mime' | 'filename';
  pattern: string;
  category: string;
  subcategory: string | null;
}

function normalizeText(value: string) {
  return value.normalize('NFC').trim().toLowerCase();
}

function customRules(kind: ClassificationRule['kind']) {
  return db.prepare(
    'SELECT kind, pattern, category, subcategory FROM classification_rules WHERE kind = ? AND enabled = 1 ORDER BY priority DESC, id DESC',
  ).all(kind) as ClassificationRule[];
}

export function hasCustomClassificationMatch(input: { title?: string; mimeType?: string; domain?: string }) {
  const title = input.title ? normalizeText(input.title) : '';
  if (title && customRules('filename').some((rule) => title.includes(normalizeText(rule.pattern)))) return true;
  const mime = input.mimeType ? normalizeText(input.mimeType) : '';
  if (mime && customRules('mime').some((rule) => mime.startsWith(normalizeText(rule.pattern)))) return true;
  if (input.domain && customRules('domain').some((rule) => matchesDomain(input.domain!, rule.pattern))) return true;
  return false;
}

function matchesDomain(hostname: string, pattern: string) {
  const normalized = normalizeText(pattern).replace(/^\*\./, '');
  const normalizedHostname = normalizeText(hostname);
  return normalizedHostname === normalized || normalizedHostname.endsWith(`.${normalized}`);
}

export function classifyItem(input: {
  category?: unknown;
  mimeType?: unknown;
  domain?: string;
  title?: unknown;
}) {
  // 사용자가 직접 고른 값이 언제나 자동 분류보다 우선합니다.
  if (typeof input.category === 'string' && input.category.trim()) {
    return input.category.trim().slice(0, 50);
  }

  if (typeof input.title === 'string') {
    const title = normalizeText(input.title);
    const custom = customRules('filename').find((rule) => title.includes(normalizeText(rule.pattern)));
    if (custom) return custom.category;
  }

  if (typeof input.mimeType === 'string' && input.mimeType) {
    const mime = normalizeText(input.mimeType);
    const custom = customRules('mime').find((rule) => mime.startsWith(normalizeText(rule.pattern)));
    if (custom) return custom.category;
    const match = DEFAULT_MIME_CATEGORIES.find(([prefix]) => mime.startsWith(prefix));
    if (match) return match[1];
  }

  if (input.domain) {
    const hostname = input.domain.toLowerCase().replace(/^www\./, '');
    const legacyRules = db.prepare(
      'SELECT domain_pattern, target_category FROM rules ORDER BY length(domain_pattern) DESC',
    ).all() as Array<{ domain_pattern: string; target_category: string }>;
    const managed = customRules('domain').find((rule) => matchesDomain(hostname, rule.pattern));
    if (managed) return managed.category;
    const custom = legacyRules.find((rule) => matchesDomain(hostname, rule.domain_pattern));
    if (custom) return custom.target_category;

    const preset = Object.entries(DEFAULT_DOMAIN_CATEGORIES).find(([pattern]) => matchesDomain(hostname, pattern));
    if (preset) return preset[1];
  }

  return '기타';
}

export function classifySubcategory(input: {
  category: string;
  title?: unknown;
  subcategory?: unknown;
  mimeType?: unknown;
  domain?: string;
}) {
  if (typeof input.subcategory === 'string' && input.subcategory.trim()) {
    return input.subcategory.trim().slice(0, 50);
  }

  const title = typeof input.title === 'string' ? normalizeText(input.title) : '';
  const filenameRule = customRules('filename').find((rule) =>
    title.includes(normalizeText(rule.pattern)) && rule.category === input.category,
  );
  if (filenameRule?.subcategory) return filenameRule.subcategory;

  if (typeof input.mimeType === 'string') {
    const mimeRule = customRules('mime').find((rule) =>
      normalizeText(input.mimeType!.toString()).startsWith(normalizeText(rule.pattern)) && rule.category === input.category,
    );
    if (mimeRule?.subcategory) return mimeRule.subcategory;
  }

  if (input.domain) {
    const domainRule = customRules('domain').find((rule) =>
      matchesDomain(input.domain!.replace(/^www\./, ''), rule.pattern) && rule.category === input.category,
    );
    if (domainRule?.subcategory) return domainRule.subcategory;
  }
  const rules = input.category === '문서'
    ? DEFAULT_DOCUMENT_SUBCATEGORIES
    : input.category === '스프레드시트'
      ? DEFAULT_SPREADSHEET_SUBCATEGORIES
      : null;

  if (!rules) return null;
  const matched = rules.find(([, keywords]) => keywords.some((keyword) => title.includes(keyword)));
  if (matched) return matched[0];
  return input.category === '문서' ? '기타 문서' : '기타 스프레드시트';
}
