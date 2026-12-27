// POST /api/history/delete
// Deletes single or all records from speaking_dialogues or review_history using service_role.
// Protected by VOCALIST_API_SECRET so strict anon read-only RLS stays intact.
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getSupabaseAdmin, parseJsonBody, requireApiAuth } from '../_lib/serverEnv.js';

interface DeleteHistoryBody {
  target?: 'speaking' | 'vocab' | 'all_speaking' | 'all_vocab';
  id?: string;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Phương thức không được hỗ trợ.' });
  }
  if (!requireApiAuth(req, res)) return;

  try {
    const body = parseJsonBody<DeleteHistoryBody>(req);
    const target = body.target;
    const admin = getSupabaseAdmin();

    if (target === 'speaking' || target === 'vocab') {
      const id = String(body.id ?? '').trim();
      if (!UUID_RE.test(id)) {
        return res.status(400).json({ error: 'Mã bản ghi lịch sử không hợp lệ.' });
      }
      const table = target === 'speaking' ? 'speaking_dialogues' : 'review_history';
      const { error } = await admin.from(table).delete().eq('id', id);
      if (error) throw error;
      return res.status(200).json({ ok: true, deletedId: id, target });
    }

    if (target === 'all_speaking' || target === 'all_vocab') {
      const table = target === 'all_speaking' ? 'speaking_dialogues' : 'review_history';
      const { error } = await admin.from(table).delete().not('id', 'is', null);
      if (error) throw error;
      return res.status(200).json({ ok: true, cleared: true, target });
    }

    return res.status(400).json({ error: 'Mục tiêu xóa lịch sử không hợp lệ.' });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Không thể xóa lịch sử nhận xét.';
    return res.status(500).json({ error: message });
  }
}
