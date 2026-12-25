-- Marks this database as a demo and loads the fictional data. Run once on an empty database,
-- after `npm run seed:users`. Never run it on a real one: it enables "Reset demo data".
insert into private.demo_environment default values on conflict do nothing;
select private.load_demo_data();
