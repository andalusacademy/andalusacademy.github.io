import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json; charset=utf-8"
};
const TABLES = ["users","programs","students","attendance","subjects","grades","procedures","student_files","reservations","lectures","lecture_attendance","leads","payments","user_profiles","activity_log","session_log","expenses","schedule_sessions","tasks","certificate_templates","exams","exam_questions","exam_attempts","contact_log","system_settings","marketing_campaigns","lead_followups","student_evaluations","alumni_placements","cash_register_logs","gallery_albums","gallery_photos","competitions","competition_entries","attendance_session_exclusions","quiz_bank_questions","quiz_settings","quiz_daily_sessions","quiz_answers","quiz_weekly_scores","certificate_records","daily_revenue","ai_conversations","student_achievements","competition_security_logs","competition_face_enrollments","competition_face_verified_sessions","weekly_quiz_access_audit","student_disciplinary_actions","student_requests","notifications","andalus_ai_tasks","student_portal_access_logs","study_summaries","study_summary_questions","study_summary_orders","study_summary_entitlements","study_summary_activity","notification_receipts","student_device_bindings","student_device_auth_attempts","student_passkeys","student_passkey_challenges","student_passkey_sessions","study_summary_packages","study_summary_package_items","golden_league_settings","golden_league_question_starts","employee_activity_log","student_ai_plans","student_ai_access","student_ai_orders","student_ai_usage_daily","student_ai_sessions","exam_drafts","exam_student_targets","exam_grade_attempts","exam_question_generation_batches","exam_question_bank","staff_attendance_settings","staff_attendance_credentials","staff_attendance_challenges","staff_attendance_shifts","staff_attendance_sessions","staff_attendance_events","staff_attendance_exceptions","study_summary_target_students","study_summary_store_state","academy_videos","academy_video_orders","academy_video_entitlements","academy_video_settings"];
const PRIVATE_TABLES = ["private.paper_exam_results"];
const ALL_TABLES = [...TABLES, ...PRIVATE_TABLES];
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: CORS });

async function adminClient(req: Request) {
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!token) throw new Error("يلزم تسجيل الدخول.");
  const url = Deno.env.get("SUPABASE_URL")!;
  const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const authClient = createClient(url, anon, { global: { headers: { Authorization: `Bearer ${token}` } } });
  const { data: { user }, error } = await authClient.auth.getUser(token);
  if (error || !user) throw new Error("جلسة الدخول غير صالحة.");
  const db = createClient(url, service);
  const { data: profile, error: profileError } = await db.from("user_profiles")
    .select("id,role,is_active").eq("id", user.id).maybeSingle();
  if (profileError || !profile || profile.is_active === false || profile.role !== "admin") {
    throw new Error("هذه الخدمة متاحة لمدير الأكاديمية فقط.");
  }
  return { db, user };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    const { db } = await adminClient(req);
    const body = await req.json();
    const action = String(body?.action || "");

    if (action === "manifest") {
      const { data: buckets, error } = await db.storage.listBuckets();
      if (error) throw error;
      return json({
        format: "ANDALUS_BACKUP",
        format_version: 1,
        created_at: new Date().toISOString(),
        tables: TABLES,
        private_tables: PRIVATE_TABLES,
        buckets: (buckets || []).map((b: any) => ({ name: b.name, id: b.id, public: b.public })),
        auth_users_note: "User metadata only; passwords and password hashes are not exportable."
      });
    }

    if (action === "schema-manifest") {
      const { data: schema, error } = await db.rpc("andalus_export_backup_schema_manifest");
      if (error) throw error;
      return json({ schema });
    }

    if (action === "table") {
      const table = String(body?.table || "");
      if (!ALL_TABLES.includes(table)) return json({ error: "جدول غير مسموح." }, 400);
      const offset = Math.max(0, Math.min(Number(body?.offset) || 0, 10000000));
      const limit = Math.max(1, Math.min(Number(body?.limit) || 500, 1000));
      if (table === "private.paper_exam_results") {
        const { data, error } = await db.rpc("export_private_paper_exam_results_backup", {
          p_offset: offset,
          p_limit: limit
        });
        if (error) throw error;
        const rows = Array.isArray(data?.rows) ? data.rows : [];
        return json({ table, offset, count: rows.length, rows, done: data?.done ?? rows.length < limit });
      }
      const parts = table.split(".");
      const query = parts.length === 2 ? db.schema(parts[0]).from(parts[1]) : db.from(table);
      if (table === "employee_activity_log") {
        // Keep the bigint cursor as text to avoid precision loss in JavaScript.
        const rawCursor = body?.cursor_id;
        const cursorId = rawCursor === null || rawCursor === undefined || rawCursor === ""
          ? null
          : String(rawCursor);
        if (cursorId !== null && !/^\\d+$/.test(cursorId)) {
          return json({ error: "مؤشر قراءة غير صالح." }, 400);
        }
        // Apply filters before ordering/limit transforms so PostgREST receives id=gt.<cursor>.
        let activityQuery = query.select("*");
        if (cursorId !== null) activityQuery = activityQuery.gt("id", cursorId);
        const { data, error } = await activityQuery
          .order("id", { ascending: true })
          .limit(limit);
        if (error) throw error;
        const rows = data || [];
        const nextCursor = rows.length ? String(rows[rows.length - 1].id) : cursorId;
        return json({
          table,
          count: rows.length,
          rows,
          done: rows.length < limit,
          next_cursor_id: nextCursor
        });
      }
      const { data, error } = await query.select("*").range(offset, offset + limit - 1);
      if (error) throw error;
      return json({ table, offset, count: (data || []).length, rows: data || [], done: (data || []).length < limit });
    }

    if (action === "storage-list") {
      const bucket = String(body?.bucket || "");
      const prefix = String(body?.prefix || "");
      const offset = Math.max(0, Number(body?.offset) || 0);
      const { data, error } = await db.storage.from(bucket).list(prefix, {
        limit: 100, offset, sortBy: { column: "name", order: "asc" }
      });
      if (error) throw error;
      return json({ bucket, prefix, items: data || [], done: (data || []).length < 100 });
    }

    if (action === "storage-download") {
      const bucket = String(body?.bucket || "");
      const path = String(body?.path || "");
      if (!bucket || !path || path.includes("..")) return json({ error: "مسار ملف غير صالح." }, 400);
      const { data, error } = await db.storage.from(bucket).download(path);
      if (error || !data) throw error || new Error("تعذر تنزيل الملف.");
      const headers = new Headers(CORS);
      headers.set("Content-Type", data.type || "application/octet-stream");
      headers.set("Content-Disposition", "attachment");
      headers.set("Cache-Control", "no-store");
      return new Response(data, { headers });
    }

    if (action === "auth-users") {
      const page = Math.max(1, Number(body?.page) || 1);
      const { data, error } = await db.auth.admin.listUsers({ page, perPage: 500 });
      if (error) throw error;
      const users = (data?.users || []).map((u: any) => ({
        id: u.id, email: u.email, phone: u.phone, created_at: u.created_at,
        updated_at: u.updated_at, last_sign_in_at: u.last_sign_in_at,
        email_confirmed_at: u.email_confirmed_at, phone_confirmed_at: u.phone_confirmed_at,
        app_metadata: u.app_metadata, user_metadata: u.user_metadata,
        is_anonymous: u.is_anonymous
      }));
      return json({ page, users, done: users.length < 500,
        note: "Passwords, password hashes, refresh tokens and active sessions are intentionally excluded." });
    }

    return json({ error: "إجراء غير معروف." }, 400);
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "حدث خطأ غير متوقع." }, 400);
  }
});