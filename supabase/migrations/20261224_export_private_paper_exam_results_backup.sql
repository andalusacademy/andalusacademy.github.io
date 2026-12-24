create or replace function public.export_private_paper_exam_results_backup(
  p_offset integer default 0,
  p_limit integer default 500
)
returns jsonb
language sql
security definer
set search_path = pg_catalog, private, public
as $$
  with page as (
    select *
    from private.paper_exam_results
    order by created_at asc nulls first, id asc
    offset greatest(coalesce(p_offset, 0), 0)
    limit least(greatest(coalesce(p_limit, 500), 1), 1000)
  ),
  page_count as (
    select count(*)::integer as n from page
  )
  select jsonb_build_object(
    'rows', coalesce((select jsonb_agg(to_jsonb(page)) from page), '[]'::jsonb),
    'count', (select n from page_count),
    'done', (select n from page_count) < least(greatest(coalesce(p_limit, 500), 1), 1000)
  );
$$;

revoke all on function public.export_private_paper_exam_results_backup(integer, integer) from public, anon, authenticated;
grant execute on function public.export_private_paper_exam_results_backup(integer, integer) to service_role;