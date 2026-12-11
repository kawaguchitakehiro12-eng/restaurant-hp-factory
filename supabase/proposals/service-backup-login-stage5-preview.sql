begin;
create role sakupage_stage5_backup_login nologin nosuperuser nocreatedb nocreaterole noinherit noreplication nobypassrls;
grant sakupage_stage5_backup_reader to sakupage_stage5_backup_login with inherit false,set true;
commit;
