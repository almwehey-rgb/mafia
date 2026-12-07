-- Preserve the installed function and privileges; expand only its role allowlist.
DO $migration$
DECLARE
  definition text;
  old_list text := $old$'vigilante','witch','serial_killer','jester','cupid','escort','revealer'$old$;
  new_list text := $new$'vigilante','witch','serial_killer','jester','cupid','escort','revealer','framed_citizen','tracker','survivor','judge','switcher'$new$;
BEGIN
  SELECT pg_get_functiondef('public.mafia_start_match(text,bigint,text,text,text,jsonb,jsonb,integer,integer,integer)'::regprocedure) INTO definition;
  IF position(new_list in definition) > 0 THEN RETURN; END IF;
  IF position(old_list in definition) = 0 OR
     (length(definition) - length(replace(definition,old_list,''))) / length(old_list) <> 1 THEN
    RAISE EXCEPTION 'Unexpected mafia_start_match definition; no change applied';
  END IF;
  EXECUTE replace(definition,old_list,new_list);
END
$migration$;
