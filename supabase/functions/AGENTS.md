# supabase/functions
- Buyer inspection offer: stage, eligibility and price rules live only in _shared/inspectionUpsell.ts; accept via accept_inspection_upsell; offer emails always check marketing_email_optouts.
- Bike category export: row/week/CSV rules live only in _shared/bikeCategoryExport.ts (tested from src/lib); weekly files are served by signed link from bike-category-export, never by storage policy.
