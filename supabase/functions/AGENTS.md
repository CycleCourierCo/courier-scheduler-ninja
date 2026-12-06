# supabase/functions
- Buyer inspection offer: stage, eligibility and price rules live only in _shared/inspectionUpsell.ts; accept via accept_inspection_upsell; offer emails always check marketing_email_optouts.
- Bike category export: row/week/CSV rules live only in _shared/bikeCategoryExport.ts (tested from src/lib); weekly files are served by signed link from bike-category-export, never by storage policy.
- Isle of Man: orders.iom_* milestone columns are read-only mirrors of the shared ferry columns (foam_*, ni_inbound_*, ni_bfs_number) kept by the zz_orders_sync_iom_fields trigger — stamp the shared columns only. An Isle of Man end always wins region/direction, and legFerryRegion gives each leg its own partner (IoM ↔ NI uses both), so vans never drive to an island or NI door.
