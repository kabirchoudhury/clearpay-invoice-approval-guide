create table public.vendors (vendor_id text primary key, vendor_name text not null, aliases text, branch text, category text, status text, remit_to_bank text, payment_terms text, tax_id text, phone_on_file text);
create table public.po_headers (po_number text primary key, vendor_id text references public.vendors(vendor_id), po_date date, description text, po_total numeric, invoiced_to_date numeric, remaining_balance numeric, status text, requester text, currency text);
create table public.po_lines (id bigserial primary key, po_number text references public.po_headers(po_number), line_no int, vendor_id text, description text, charge_type text, qty numeric, uom text, unit_price numeric, line_amount numeric);
create table public.invoice_history (id bigserial primary key, vendor_id text, invoice_number text, invoice_date date, po_number text, invoice_total numeric, status text, paid_date date);
create table public.contract_rates (id bigserial primary key, vendor_id text, charge_type text, rate text, uom text, free_time text, rule text);

create table public.invoice_runs (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  file_name text not null,
  file_path text not null,
  status text not null default 'processing' check (status in ('processing','completed','failed')),
  current_stage int not null default 1,
  decision text,
  decision_label text,
  assigned_queue text,
  vendor_id text,
  invoice_number text,
  po_number text,
  invoice_total numeric,
  approved_amount numeric,
  confidence_overall numeric,
  is_scanned boolean not null default false,
  extraction jsonb,
  checks jsonb,
  reasoning text,
  next_action text,
  processing_ms int,
  reviewer_action text,
  reviewer_note text,
  reviewed_at timestamptz
);
create table public.run_stages (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.invoice_runs(id) on delete cascade,
  stage_no int not null,
  stage_name text not null,
  status text not null default 'pending' check (status in ('pending','running','passed','warning','failed')),
  summary text,
  details jsonb,
  started_at timestamptz,
  finished_at timestamptz,
  unique (run_id, stage_no)
);
create table public.audit_log (
  id uuid primary key default gen_random_uuid(),
  run_id uuid references public.invoice_runs(id) on delete cascade,
  at timestamptz not null default now(),
  actor text not null,
  action text not null,
  detail text
);
create table public.settings (key text primary key, value jsonb not null);

create index po_headers_vendor_id_idx on public.po_headers (vendor_id);
create index po_lines_po_number_idx on public.po_lines (po_number, line_no);
create index invoice_history_vendor_id_idx on public.invoice_history (vendor_id);
create index contract_rates_vendor_idx on public.contract_rates (vendor_id, charge_type);
create index invoice_runs_created_at_idx on public.invoice_runs (created_at desc);
create index invoice_runs_vendor_id_idx on public.invoice_runs (vendor_id);
create index audit_log_run_id_idx on public.audit_log (run_id, at);

grant select on public.vendors, public.po_headers, public.po_lines, public.invoice_history, public.contract_rates, public.invoice_runs, public.run_stages, public.audit_log, public.settings to anon, authenticated;
grant all on public.vendors, public.po_headers, public.po_lines, public.invoice_history, public.contract_rates, public.invoice_runs, public.run_stages, public.audit_log, public.settings to service_role;
grant usage, select on all sequences in schema public to service_role;

alter table public.vendors enable row level security;
alter table public.po_headers enable row level security;
alter table public.po_lines enable row level security;
alter table public.invoice_history enable row level security;
alter table public.contract_rates enable row level security;
alter table public.invoice_runs enable row level security;
alter table public.run_stages enable row level security;
alter table public.audit_log enable row level security;
alter table public.settings enable row level security;

create policy "Anyone can read vendors" on public.vendors for select to anon, authenticated using (true);
create policy "Anyone can read po_headers" on public.po_headers for select to anon, authenticated using (true);
create policy "Anyone can read po_lines" on public.po_lines for select to anon, authenticated using (true);
create policy "Anyone can read invoice_history" on public.invoice_history for select to anon, authenticated using (true);
create policy "Anyone can read contract_rates" on public.contract_rates for select to anon, authenticated using (true);
create policy "Anyone can read invoice_runs" on public.invoice_runs for select to anon, authenticated using (true);
create policy "Anyone can read run_stages" on public.run_stages for select to anon, authenticated using (true);
create policy "Anyone can read audit_log" on public.audit_log for select to anon, authenticated using (true);
create policy "Anyone can read settings" on public.settings for select to anon, authenticated using (true);

alter publication supabase_realtime add table public.invoice_runs;
alter publication supabase_realtime add table public.run_stages;

insert into public.settings (key, value) values
('high_value_threshold', '10000'),
('price_tolerance_pct', '2'),
('price_tolerance_abs', '50'),
('fuel_tolerance_pct', '5'),
('min_confidence', '0.90');

insert into public.vendors (vendor_id, vendor_name, aliases, branch, category, status, remit_to_bank, payment_terms, tax_id, phone_on_file) values
('V-10021', 'Ridgeline Carriers LLC', 'Ridgeline Carriers|Ridgeline Carriers L.L.C.', 'Dallas TX (HQ)', 'Truckload Carrier', 'Active', 'First Horizon ****5512', 'Net 30', '75-3318842', '(214) 555-0182'),
('V-10090', 'Ridgeline Carriers', NULL, 'Dallas TX', 'Truckload Carrier', 'Inactive', 'Comerica ****0071', 'Net 30', '75-3318842', '(214) 555-0182'),
('V-10034', 'Lone Star Fuel Supply Co.', 'Lone Star Fuel', 'Houston TX', 'Fuel Supplier', 'Active', 'Frost Bank ****7740', 'Net 15', '76-2290115', '(713) 555-0144'),
('V-10047', 'Apex Fleet Maintenance Inc.', 'Apex Fleet Maint.|Apex Fleet', 'Columbus OH', 'Fleet Maintenance', 'Active', 'Huntington ****3306', 'Net 30', '31-1820457', '(614) 555-0119'),
('V-10052', 'Harborview Terminal Operators', 'Harborview Terminals|HTO', 'Long Beach CA', 'Port & Terminal', 'Active', 'Wells Fargo ****8820', 'Net 30', '95-4471209', '(562) 555-0167'),
('V-10063', 'Crossborder Customs Brokerage Inc.', 'Crossborder Customs|CCB Laredo', 'Laredo TX', 'Customs Broker', 'Active', 'IBC Bank ****1186', 'Net 15', '74-2561930', '(956) 555-0133'),
('V-10064', 'Crossborder Customs Brokerage Inc.', 'Crossborder Customs - El Paso|CCB El Paso', 'El Paso TX', 'Customs Broker', 'Active', 'IBC Bank ****2417', 'Net 15', '74-2561930', '(915) 555-0158'),
('V-10071', 'Summit Warehousing Group', 'Summit Warehousing|Summit WHG', 'Indianapolis IN', 'Warehouse Operator', 'Active', 'PNC ****6623', 'Net 45', '35-2098341', '(317) 555-0190'),
('V-10088', 'Great Lakes Intermodal Rail', 'GLIR|Great Lakes Intermodal', 'Chicago IL', 'Rail / Intermodal', 'Active', 'BMO ****4409', 'Net 30', '36-4419028', '(312) 555-0176');

insert into public.po_headers (po_number, vendor_id, po_date, description, po_total, invoiced_to_date, remaining_balance, status, requester, currency) values
('4500018231', 'V-10021', '2026-12-02', 'Linehaul - Load 778120', 4305.0, 0.0, 4305.0, 'Open', 'T. Alvarez', 'USD'),
('4500018245', 'V-10088', '2026-11-20', 'Intermodal - 4 containers CHI-KC', 7800.0, 3900.0, 3900.0, 'Partially Invoiced', 'R. Okafor', 'USD'),
('4500018252', 'V-10047', '2026-12-08', 'Tractor 4471 brake repair', 2142.1, 0.0, 2142.1, 'Open', 'M. Chen', 'USD'),
('4500018260', 'V-10071', '2026-12-01', 'Indianapolis DC storage Dec-26', 3240.0, 0.0, 3240.0, 'Open', 'S. Patel', 'USD'),
('4500018270', 'V-10052', '2026-11-25', 'Long Beach terminal - vessel MSC ARIES', 28640.0, 0.0, 28640.0, 'Open', 'J. Whitfield', 'USD'),
('4500018281', 'V-10064', '2026-12-05', 'Customs clearance - El Paso / Entry 7NM-3309124', 4907.4, 0.0, 4907.4, 'Open', 'L. Romero', 'USD'),
('4500018290', 'V-10034', '2026-12-09', 'Bulk diesel - Columbus yard', 21154.4, 0.0, 21154.4, 'Open', 'T. Alvarez', 'USD');

insert into public.po_lines (po_number, line_no, vendor_id, description, charge_type, qty, uom, unit_price, line_amount) values
('4500018231', 1, 'V-10021', 'FTL dry van linehaul Dallas TX -> Memphis TN (Load 778120)', 'LINEHAUL', 1, 'LOAD', 3850.0, 3850.0),
('4500018231', 2, 'V-10021', 'Fuel surcharge (estimate, DOE index)', 'FUEL_SURCHARGE', 1, 'LOAD', 455.0, 455.0),
('4500018245', 1, 'V-10088', 'Intermodal rail 53'' container Chicago IL -> Kansas City MO', 'LINEHAUL', 4, 'CNTR', 1950.0, 7800.0),
('4500018252', 1, 'V-10047', 'Brake system service - Tractor Unit 4471 (parts)', 'PARTS', 1, 'JOB', 1284.6, 1284.6),
('4500018252', 2, 'V-10047', 'Labor - brake service', 'LABOR', 6.5, 'HR', 125.0, 812.5),
('4500018252', 3, 'V-10047', 'Shop supplies', 'SUPPLIES', 1, 'EA', 45.0, 45.0),
('4500018260', 1, 'V-10071', 'Pallet storage - December 2026', 'STORAGE', 120, 'PLT', 18.5, 2220.0),
('4500018260', 2, 'V-10071', 'Handling in/out', 'HANDLING', 240, 'PLT', 4.25, 1020.0),
('4500018270', 1, 'V-10052', 'Terminal handling charge (THC)', 'TERMINAL', 40, 'CNTR', 385.0, 15400.0),
('4500018270', 2, 'V-10052', 'Demurrage', 'DEMURRAGE', 52, 'CNTR-DAY', 165.0, 8580.0),
('4500018270', 3, 'V-10052', 'Chassis usage', 'CHASSIS', 66, 'DAY', 45.0, 2970.0),
('4500018270', 4, 'V-10052', 'Security / ISPS fee', 'SECURITY', 40, 'CNTR', 42.25, 1690.0),
('4500018281', 1, 'V-10064', 'Customs entry filing (Entry 7NM-3309124)', 'BROKERAGE', 1, 'EA', 175.0, 175.0),
('4500018281', 2, 'V-10064', 'ISF filing', 'BROKERAGE', 1, 'EA', 35.0, 35.0),
('4500018281', 3, 'V-10064', 'Single transaction bond', 'BOND', 1, 'EA', 85.0, 85.0),
('4500018281', 4, 'V-10064', 'Duties & taxes advanced (pass-through)', 'DISBURSEMENT', 1, 'EA', 4612.4, 4612.4),
('4500018290', 1, 'V-10034', 'Diesel #2 bulk delivery - Columbus yard', 'FUEL', 6200, 'GAL', 3.412, 21154.4);

insert into public.invoice_history (vendor_id, invoice_number, invoice_date, po_number, invoice_total, status, paid_date) values
('V-10021', 'RC-24-8790', '2026-11-14', '4500017955', 4105.0, 'Paid', '2026-12-12'),
('V-10047', '10427', '2026-11-03', '4500017890', 1876.4, 'Paid', '2026-12-01'),
('V-10088', 'GLIR-54870', '2026-12-01', '4500018245', 3900.0, 'Approved - Scheduled', NULL),
('V-10052', 'HTO-2026-1102', '2026-10-30', '4500017720', 19455.0, 'Paid', '2026-11-28'),
('V-10034', 'LSF-88123', '2026-11-26', '4500017998', 20841.6, 'Paid', '2026-12-10');

insert into public.contract_rates (vendor_id, charge_type, rate, uom, free_time, rule) values
('V-10088', 'DETENTION', '75.00', 'HR', '2 free hours per container', 'Billable hours above free time; max 4 billable hrs/container without pre-approval'),
('V-10021', 'DETENTION', '60.00', 'HR', '2 free hours per load', 'Requires BOL in/out timestamps'),
('V-10021', 'FUEL_SURCHARGE', 'DOE index', '%', NULL, 'Varies weekly; up to 5% variance vs PO estimate accepted'),
('V-10052', 'DEMURRAGE', '165.00', 'CNTR-DAY', '4 free days', 'Per terminal tariff 2026');