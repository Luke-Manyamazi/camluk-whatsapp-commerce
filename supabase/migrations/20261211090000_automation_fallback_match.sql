-- Automation: a "fallback" match type. A fallback rule answers when no keyword rule matched
-- (e.g. a customer just says "Hi"); the API only lets it reply when the business hasn't
-- replied in the conversation for 24 hours. Fallback rules need no keywords.

do $$
declare
    constraint_name text;
begin
    for constraint_name in
        select con.conname
        from pg_constraint con
        join pg_class rel on rel.oid = con.conrelid
        join pg_namespace nsp on nsp.oid = rel.relnamespace
        where nsp.nspname = 'public'
          and rel.relname = 'automation_rules'
          and con.contype = 'c'
          and pg_get_constraintdef(con.oid) like '%match_type%'
    loop
        execute format('alter table public.automation_rules drop constraint %I', constraint_name);
    end loop;
end
$$;

alter table public.automation_rules
    add constraint automation_rules_match_type_check
    check (match_type in ('any', 'all', 'exact', 'contains', 'fallback'));
