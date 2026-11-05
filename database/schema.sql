-- Halora PostgreSQL 18: structure and current application data exported at user request (2026-10-22).
-- Restore only into an empty database. Preserves business records, history, account password hashes and current code counters.
-- Active sessions, password-reset tokens and idempotency response caches are intentionally excluded.
-- Uploaded image files remain in the uploads volume and are not embedded in this SQL file.
-- Use psql --single-transaction --set ON_ERROR_STOP=1 --file database/schema.sql.
--
-- PostgreSQL database dump
--


-- Dumped from database version 18.6 (Debian 18.6-1.pgdg13+2)
-- Dumped by pg_dump version 18.6 (Debian 18.6-1.pgdg13+2)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: discount_percent; Type: DOMAIN; Schema: public; Owner: -
--

CREATE DOMAIN public.discount_percent AS numeric(5,2)
	CONSTRAINT discount_percent_check CHECK (((VALUE >= (0)::numeric) AND (VALUE <= (100)::numeric)));


--
-- Name: money_vnd; Type: DOMAIN; Schema: public; Owner: -
--

CREATE DOMAIN public.money_vnd AS numeric(18,0)
	CONSTRAINT money_vnd_check CHECK ((VALUE >= (0)::numeric));


--
-- Name: halora_code(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.halora_code(prefix text) RETURNS text
    LANGUAGE plpgsql
    AS $$
DECLARE number bigint;
BEGIN
 INSERT INTO business_code_counters AS counters(prefix,last_value) VALUES(prefix,1)
 ON CONFLICT ON CONSTRAINT business_code_counters_pkey DO UPDATE SET last_value=counters.last_value+1
 RETURNING last_value INTO number;
 RETURN prefix || lpad(number::text,greatest(2,length(number::text)),'0');
END $$;


--
-- Name: halora_remember_promotion_usage(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.halora_remember_promotion_usage() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 INSERT INTO promotion_usage(promotion_id,product_rule_id,order_rule_id,voucher_id,first_order_id)
 VALUES(NEW.promotion_id,NEW.product_rule_id,NEW.order_rule_id,NEW.voucher_id,NEW.order_id) ON CONFLICT DO NOTHING;
 RETURN NEW;
END $$;


--
-- Name: halora_touch(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.halora_touch() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN NEW.updated_at = clock_timestamp(); NEW.version = OLD.version + 1; RETURN NEW; END $$;


--
-- Name: halora_track_code(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.halora_track_code() RETURNS trigger
    LANGUAGE plpgsql
    AS $_$
DECLARE number bigint;
BEGIN
 -- Custom voucher codes do not participate in the sequential VC counter.
 IF TG_ARGV[1]='VC' THEN
  IF (to_jsonb(NEW)->>TG_ARGV[0]) !~ '^VC[0-9]{2,}$' THEN RETURN NEW; END IF;
  IF substring(to_jsonb(NEW)->>TG_ARGV[0] from '([0-9]+)$')::numeric >= 9223372036854775807 THEN RETURN NEW; END IF;
 END IF;
 number:=substring(to_jsonb(NEW)->>TG_ARGV[0] from '([0-9]+)$')::bigint;
 INSERT INTO business_code_counters AS counters(prefix,last_value) VALUES(TG_ARGV[1],number)
 ON CONFLICT ON CONSTRAINT business_code_counters_pkey DO UPDATE SET last_value=greatest(counters.last_value,excluded.last_value);
 RETURN NEW;
END $_$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: accounts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.accounts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    realm text NOT NULL,
    username text NOT NULL,
    email text NOT NULL,
    password_hash text NOT NULL,
    status text DEFAULT 'ACTIVE'::text NOT NULL,
    auth_version integer DEFAULT 1 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    code text DEFAULT public.halora_code('TK'::text) NOT NULL,
    CONSTRAINT accounts_business_code_format CHECK ((code ~ '^TK[0-9]{2,}$'::text)),
    CONSTRAINT accounts_realm_check CHECK ((realm = ANY (ARRAY['STAFF'::text, 'CUSTOMER'::text]))),
    CONSTRAINT accounts_status_check CHECK ((status = ANY (ARRAY['ACTIVE'::text, 'LOCKED'::text, 'INACTIVE'::text]))),
    CONSTRAINT accounts_username_check CHECK ((length(TRIM(BOTH FROM username)) > 0))
);


--
-- Name: customers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.customers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code text DEFAULT public.halora_code('KH'::text) NOT NULL,
    account_id uuid NOT NULL,
    account_realm text DEFAULT 'CUSTOMER'::text NOT NULL,
    full_name text NOT NULL,
    phone text NOT NULL,
    status text DEFAULT 'ACTIVE'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    CONSTRAINT customers_account_realm_check CHECK ((account_realm = 'CUSTOMER'::text)),
    CONSTRAINT customers_business_code_format CHECK ((code ~ '^KH[0-9]{2,}$'::text)),
    CONSTRAINT customers_status_check CHECK ((status = ANY (ARRAY['ACTIVE'::text, 'INACTIVE'::text])))
);


--
-- Name: employee_roles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.employee_roles (
    employee_id uuid NOT NULL,
    role_id uuid NOT NULL
);


--
-- Name: employees; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.employees (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code text DEFAULT public.halora_code('NV'::text) NOT NULL,
    account_id uuid,
    account_realm text DEFAULT 'STAFF'::text NOT NULL,
    full_name text NOT NULL,
    phone text NOT NULL,
    email text NOT NULL,
    "position" text NOT NULL,
    status text DEFAULT 'ACTIVE'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    CONSTRAINT employees_account_realm_check CHECK ((account_realm = 'STAFF'::text)),
    CONSTRAINT employees_business_code_format CHECK ((code ~ '^NV[0-9]{2,}$'::text)),
    CONSTRAINT employees_status_check CHECK ((status = ANY (ARRAY['ACTIVE'::text, 'INACTIVE'::text])))
);


--
-- Name: roles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.roles (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code text NOT NULL,
    name text NOT NULL,
    description text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    version integer DEFAULT 1 NOT NULL
);


--
-- Name: api_accounts; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.api_accounts AS
 SELECT a.id,
    a.code,
    a.realm,
    a.username,
    a.email,
    a.status,
    a.created_at,
    a.updated_at,
    a.version,
    c.id AS customer_id,
    e.id AS employee_id,
        CASE
            WHEN (a.realm = 'CUSTOMER'::text) THEN ARRAY[( SELECT roles.id
               FROM public.roles
              WHERE (roles.code = 'CUSTOMER'::text))]
            ELSE COALESCE(( SELECT array_agg(er.role_id ORDER BY er.role_id) AS array_agg
               FROM public.employee_roles er
              WHERE (er.employee_id = e.id)), '{}'::uuid[])
        END AS role_ids
   FROM ((public.accounts a
     LEFT JOIN public.customers c ON ((c.account_id = a.id)))
     LEFT JOIN public.employees e ON ((e.account_id = a.id)));


--
-- Name: inventory_balances; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.inventory_balances (
    variant_id uuid NOT NULL,
    stock_quantity integer DEFAULT 0 NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT inventory_balances_stock_quantity_check CHECK ((stock_quantity >= 0))
);


--
-- Name: product_variants; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.product_variants (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    product_id uuid NOT NULL,
    sku text DEFAULT public.halora_code('SKU'::text) NOT NULL,
    name text NOT NULL,
    color text,
    volume_ml double precision,
    weight_grams double precision,
    sale_price public.money_vnd NOT NULL,
    reference_cost_price public.money_vnd,
    low_stock_threshold integer DEFAULT 5 NOT NULL,
    status text DEFAULT 'ACTIVE'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    CONSTRAINT product_variants_business_code_format CHECK ((sku ~ '^SKU[0-9]{2,}$'::text)),
    CONSTRAINT product_variants_low_stock_threshold_check CHECK ((low_stock_threshold >= 0)),
    CONSTRAINT product_variants_status_check CHECK ((status = ANY (ARRAY['ACTIVE'::text, 'INACTIVE'::text]))),
    CONSTRAINT product_variants_volume_ml_check CHECK ((volume_ml > (0)::double precision)),
    CONSTRAINT product_variants_weight_grams_check CHECK ((weight_grams > (0)::double precision))
);


--
-- Name: products; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.products (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code text DEFAULT public.halora_code('SP'::text) NOT NULL,
    name text NOT NULL,
    slug text NOT NULL,
    category_id uuid NOT NULL,
    brand_id uuid NOT NULL,
    description text,
    ingredients text,
    benefits text,
    is_featured boolean DEFAULT false NOT NULL,
    status text DEFAULT 'ACTIVE'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    thumbnail_media_id uuid,
    CONSTRAINT products_business_code_format CHECK ((code ~ '^SP[0-9]{2,}$'::text)),
    CONSTRAINT products_status_check CHECK ((status = ANY (ARRAY['ACTIVE'::text, 'INACTIVE'::text])))
);


--
-- Name: api_balances; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.api_balances AS
 SELECT v.id AS variant_id,
    v.product_id,
    p.name AS product_name,
    v.name AS variant_name,
    v.sku,
    COALESCE(b.stock_quantity, 0) AS stock_quantity,
    v.low_stock_threshold,
    COALESCE(b.updated_at, v.updated_at) AS updated_at
   FROM ((public.product_variants v
     JOIN public.products p ON ((p.id = v.product_id)))
     LEFT JOIN public.inventory_balances b ON ((b.variant_id = v.id)));


--
-- Name: banners; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.banners (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code text DEFAULT public.halora_code('BN'::text) NOT NULL,
    title text NOT NULL,
    subtitle text,
    media_id uuid NOT NULL,
    link_url text,
    sort_order integer DEFAULT 0 NOT NULL,
    status text DEFAULT 'ACTIVE'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    CONSTRAINT banners_business_code_format CHECK ((code ~ '^BN[0-9]{2,}$'::text)),
    CONSTRAINT banners_status_check CHECK ((status = ANY (ARRAY['ACTIVE'::text, 'INACTIVE'::text])))
);


--
-- Name: media_assets; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.media_assets (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    url text NOT NULL,
    storage_name text NOT NULL,
    mime_type text NOT NULL,
    size integer NOT NULL,
    original_name text NOT NULL,
    account_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT media_assets_size_check CHECK ((size > 0))
);


--
-- Name: api_banners; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.api_banners AS
 SELECT b.id,
    b.code,
    b.title,
    b.subtitle,
    b.media_id,
    b.link_url,
    b.sort_order,
    b.status,
    b.created_at,
    b.updated_at,
    b.version,
    m.url AS image_url
   FROM (public.banners b
     JOIN public.media_assets m ON ((m.id = b.media_id)));


--
-- Name: brands; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.brands (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code text DEFAULT public.halora_code('TH'::text) NOT NULL,
    name text NOT NULL,
    description text,
    status text DEFAULT 'ACTIVE'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    thumbnail_media_id uuid,
    CONSTRAINT brands_business_code_format CHECK ((code ~ '^TH[0-9]{2,}$'::text)),
    CONSTRAINT brands_status_check CHECK ((status = ANY (ARRAY['ACTIVE'::text, 'INACTIVE'::text])))
);


--
-- Name: api_brands; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.api_brands AS
 SELECT b.id,
    b.code,
    b.name,
    b.description,
    b.status,
    b.created_at,
    b.updated_at,
    b.version,
    b.thumbnail_media_id,
    m.url AS thumbnail_url
   FROM (public.brands b
     LEFT JOIN public.media_assets m ON ((m.id = b.thumbnail_media_id)));


--
-- Name: api_customers; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.api_customers AS
 SELECT c.id,
    c.code,
    c.account_id,
    c.full_name,
    c.phone,
    a.email,
    c.status,
    a.status AS account_status,
    c.created_at,
    c.updated_at,
    c.version
   FROM (public.customers c
     JOIN public.accounts a ON ((a.id = c.account_id)));


--
-- Name: order_discounts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.order_discounts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    order_id uuid NOT NULL,
    scope text NOT NULL,
    promotion_id uuid NOT NULL,
    promotion_name text NOT NULL,
    variant_id uuid,
    product_rule_id uuid,
    order_rule_id uuid,
    voucher_id uuid,
    voucher_code text,
    amount public.money_vnd NOT NULL,
    CONSTRAINT order_discounts_check CHECK ((((scope = 'PRODUCT'::text) AND (product_rule_id IS NOT NULL) AND (variant_id IS NOT NULL) AND (order_rule_id IS NULL) AND (voucher_id IS NULL)) OR ((scope = 'ORDER'::text) AND (order_rule_id IS NOT NULL) AND (variant_id IS NULL) AND (product_rule_id IS NULL) AND (voucher_id IS NULL)) OR ((scope = 'VOUCHER'::text) AND (voucher_id IS NOT NULL) AND (variant_id IS NULL) AND (product_rule_id IS NULL) AND (order_rule_id IS NULL)))),
    CONSTRAINT order_discounts_scope_check CHECK ((scope = ANY (ARRAY['PRODUCT'::text, 'ORDER'::text, 'VOUCHER'::text])))
);


--
-- Name: api_discounts; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.api_discounts AS
 SELECT scope,
    promotion_id,
    COALESCE(product_rule_id, order_rule_id, voucher_id) AS rule_id,
    variant_id,
    promotion_name,
    voucher_code,
    amount,
    order_id
   FROM public.order_discounts;


--
-- Name: api_employees; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.api_employees AS
 SELECT id,
    code,
    account_id,
    full_name,
    phone,
    email,
    "position",
    status,
    created_at,
    updated_at,
    version,
    COALESCE(( SELECT array_agg(er.role_id ORDER BY er.role_id) AS array_agg
           FROM public.employee_roles er
          WHERE (er.employee_id = e.id)), '{}'::uuid[]) AS role_ids
   FROM public.employees e;


--
-- Name: product_images; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.product_images (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    product_id uuid NOT NULL,
    variant_id uuid,
    media_id uuid NOT NULL,
    alt_text text,
    sort_order integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    CONSTRAINT product_images_sort_order_check CHECK ((sort_order >= 0))
);


--
-- Name: api_images; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.api_images AS
 SELECT i.id,
    i.product_id,
    i.variant_id,
    i.media_id,
    i.alt_text,
    i.sort_order,
    i.created_at,
    i.updated_at,
    i.version,
    m.url
   FROM (public.product_images i
     JOIN public.media_assets m ON ((m.id = i.media_id)));


--
-- Name: order_promotion_rules; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.order_promotion_rules (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    promotion_id uuid NOT NULL,
    min_order_amount public.money_vnd NOT NULL,
    discount_percent public.discount_percent NOT NULL,
    max_discount_amount public.money_vnd,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    code text DEFAULT public.halora_code('KMHD'::text) NOT NULL,
    promotion_type text GENERATED ALWAYS AS ('ORDER'::text) STORED,
    discount_type text DEFAULT 'PERCENT'::text NOT NULL,
    discount_amount numeric(18,0),
    CONSTRAINT order_promotion_rules_check CHECK ((((discount_type = 'PERCENT'::text) AND (discount_amount IS NULL)) OR ((discount_type = 'FIXED'::text) AND (discount_amount IS NOT NULL) AND ((discount_percent)::numeric = (0)::numeric)))),
    CONSTRAINT order_promotion_rules_code_check CHECK ((code ~ '^KMHD[0-9]{2,}$'::text)),
    CONSTRAINT order_promotion_rules_discount_amount_check CHECK ((discount_amount >= (0)::numeric)),
    CONSTRAINT order_promotion_rules_discount_type_check CHECK ((discount_type = ANY (ARRAY['PERCENT'::text, 'FIXED'::text])))
);


--
-- Name: promotion_usage; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.promotion_usage (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    promotion_id uuid NOT NULL,
    product_rule_id uuid,
    order_rule_id uuid,
    voucher_id uuid,
    first_order_id uuid NOT NULL,
    used_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT promotion_usage_check CHECK ((num_nonnulls(product_rule_id, order_rule_id, voucher_id) = 1))
);


--
-- Name: api_order_promotion_rules; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.api_order_promotion_rules AS
 SELECT id,
    promotion_id,
    min_order_amount,
    discount_percent,
    max_discount_amount,
    created_at,
    updated_at,
    version,
    code,
    (EXISTS ( SELECT 1
           FROM public.promotion_usage u
          WHERE (u.order_rule_id = r.id))) AS has_usage,
    discount_type,
    discount_amount
   FROM public.order_promotion_rules r;


--
-- Name: orders; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.orders (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    order_code text DEFAULT public.halora_code('DH'::text) NOT NULL,
    customer_id uuid NOT NULL,
    customer_name text NOT NULL,
    status text DEFAULT 'PENDING_CONFIRMATION'::text NOT NULL,
    payment_method text NOT NULL,
    recipient_name text NOT NULL,
    recipient_phone text NOT NULL,
    address_line text NOT NULL,
    province_name text NOT NULL,
    ward_name text NOT NULL,
    note text,
    subtotal_amount public.money_vnd NOT NULL,
    product_discount_amount public.money_vnd NOT NULL,
    order_discount_amount public.money_vnd NOT NULL,
    voucher_discount_amount public.money_vnd NOT NULL,
    shipping_fee public.money_vnd NOT NULL,
    total_amount public.money_vnd NOT NULL,
    confirmed_at timestamp with time zone,
    shipped_at timestamp with time zone,
    completed_at timestamp with time zone,
    cancelled_at timestamp with time zone,
    cancellation_reason text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    CONSTRAINT orders_business_code_format CHECK ((order_code ~ '^DH[0-9]{2,}$'::text)),
    CONSTRAINT orders_check CHECK (((((product_discount_amount)::numeric + (order_discount_amount)::numeric) + (voucher_discount_amount)::numeric) <= (subtotal_amount)::numeric)),
    CONSTRAINT orders_check1 CHECK (((total_amount)::numeric = (((((subtotal_amount)::numeric - (product_discount_amount)::numeric) - (order_discount_amount)::numeric) - (voucher_discount_amount)::numeric) + (shipping_fee)::numeric))),
    CONSTRAINT orders_payment_method_check CHECK ((payment_method = ANY (ARRAY['COD'::text, 'BANK_TRANSFER'::text]))),
    CONSTRAINT orders_status_check CHECK ((status = ANY (ARRAY['PENDING_CONFIRMATION'::text, 'CONFIRMED'::text, 'SHIPPING'::text, 'COMPLETED'::text, 'CANCELLED'::text])))
);


--
-- Name: payments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    order_id uuid NOT NULL,
    method text NOT NULL,
    amount public.money_vnd NOT NULL,
    status text DEFAULT 'PENDING'::text NOT NULL,
    reference text,
    note text,
    paid_at timestamp with time zone,
    created_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT payments_amount_check CHECK (((amount)::numeric > (0)::numeric)),
    CONSTRAINT payments_method_check CHECK ((method = ANY (ARRAY['COD'::text, 'BANK_TRANSFER'::text]))),
    CONSTRAINT payments_status_check CHECK ((status = ANY (ARRAY['PENDING'::text, 'SUCCEEDED'::text, 'FAILED'::text, 'CANCELLED'::text])))
);


--
-- Name: refunds; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.refunds (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    order_id uuid NOT NULL,
    payment_id uuid NOT NULL,
    amount public.money_vnd NOT NULL,
    status text DEFAULT 'PENDING'::text NOT NULL,
    reference text,
    reason text,
    refunded_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT refunds_amount_check CHECK (((amount)::numeric > (0)::numeric)),
    CONSTRAINT refunds_status_check CHECK ((status = ANY (ARRAY['PENDING'::text, 'SUCCEEDED'::text, 'FAILED'::text])))
);


--
-- Name: api_orders; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.api_orders AS
 SELECT id,
    order_code,
    customer_id,
    customer_name,
    status,
    payment_method,
    recipient_name,
    recipient_phone,
    address_line,
    province_name,
    ward_name,
    note,
    subtotal_amount,
    product_discount_amount,
    order_discount_amount,
    voucher_discount_amount,
    shipping_fee,
    total_amount,
    confirmed_at,
    shipped_at,
    completed_at,
    cancelled_at,
    cancellation_reason,
    created_at,
    updated_at,
    version,
    (COALESCE(( SELECT sum((p.amount)::numeric) AS sum
           FROM public.payments p
          WHERE ((p.order_id = o.id) AND (p.status = 'SUCCEEDED'::text))), (0)::numeric))::numeric(18,0) AS paid_amount,
    (COALESCE(( SELECT sum((r.amount)::numeric) AS sum
           FROM public.refunds r
          WHERE ((r.order_id = o.id) AND (r.status = 'SUCCEEDED'::text))), (0)::numeric))::numeric(18,0) AS refunded_amount
   FROM public.orders o;


--
-- Name: product_promotion_rules; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.product_promotion_rules (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    promotion_id uuid NOT NULL,
    product_id uuid NOT NULL,
    variant_id uuid,
    discount_percent public.discount_percent NOT NULL,
    min_quantity integer NOT NULL,
    max_discount_amount public.money_vnd,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    code text DEFAULT public.halora_code('KMSP'::text) NOT NULL,
    promotion_type text GENERATED ALWAYS AS ('PRODUCT'::text) STORED,
    discount_type text DEFAULT 'PERCENT'::text NOT NULL,
    discount_amount numeric(18,0),
    CONSTRAINT product_promotion_rules_check CHECK ((((discount_type = 'PERCENT'::text) AND (discount_amount IS NULL)) OR ((discount_type = 'FIXED'::text) AND (discount_amount IS NOT NULL) AND ((discount_percent)::numeric = (0)::numeric)))),
    CONSTRAINT product_promotion_rules_code_check CHECK ((code ~ '^KMSP[0-9]{2,}$'::text)),
    CONSTRAINT product_promotion_rules_discount_amount_check CHECK ((discount_amount >= (0)::numeric)),
    CONSTRAINT product_promotion_rules_discount_type_check CHECK ((discount_type = ANY (ARRAY['PERCENT'::text, 'FIXED'::text]))),
    CONSTRAINT product_promotion_rules_min_quantity_check CHECK ((min_quantity >= 0))
);


--
-- Name: api_product_promotion_rules; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.api_product_promotion_rules AS
 SELECT id,
    promotion_id,
    product_id,
    variant_id,
    discount_percent,
    min_quantity,
    max_discount_amount,
    created_at,
    updated_at,
    version,
    code,
    (EXISTS ( SELECT 1
           FROM public.promotion_usage u
          WHERE (u.product_rule_id = r.id))) AS has_usage,
    discount_type,
    discount_amount
   FROM public.product_promotion_rules r;


--
-- Name: api_products; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.api_products AS
 SELECT p.id,
    p.code,
    p.name,
    p.slug,
    p.category_id,
    p.brand_id,
    p.description,
    p.ingredients,
    p.benefits,
    p.is_featured,
    p.status,
    p.created_at,
    p.updated_at,
    p.version,
    p.thumbnail_media_id,
    COALESCE(m.url, ( SELECT i.url
           FROM public.api_images i
          WHERE (i.product_id = p.id)
          ORDER BY i.sort_order, i.id
         LIMIT 1)) AS thumbnail_url
   FROM (public.products p
     LEFT JOIN public.media_assets m ON ((m.id = p.thumbnail_media_id)));


--
-- Name: promotions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.promotions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code text DEFAULT public.halora_code('KM'::text) NOT NULL,
    name text NOT NULL,
    description text,
    starts_at timestamp with time zone NOT NULL,
    ends_at timestamp with time zone NOT NULL,
    status text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    type text NOT NULL,
    max_uses integer,
    CONSTRAINT promotions_business_code_format CHECK ((code ~ '^KM[0-9]{2,}$'::text)),
    CONSTRAINT promotions_check CHECK ((starts_at <= ends_at)),
    CONSTRAINT promotions_max_uses_check CHECK ((max_uses >= 0)),
    CONSTRAINT promotions_status_check CHECK ((status = ANY (ARRAY['DRAFT'::text, 'ACTIVE'::text, 'PAUSED'::text, 'ENDED'::text]))),
    CONSTRAINT promotions_type_check CHECK ((type = ANY (ARRAY['PRODUCT'::text, 'ORDER'::text, 'VOUCHER'::text])))
);


--
-- Name: vouchers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.vouchers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    promotion_id uuid NOT NULL,
    code text DEFAULT public.halora_code('VC'::text) NOT NULL,
    discount_percent public.discount_percent NOT NULL,
    min_order_amount public.money_vnd NOT NULL,
    max_discount_amount public.money_vnd,
    max_uses integer,
    per_customer_limit integer NOT NULL,
    status text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    promotion_type text GENERATED ALWAYS AS ('VOUCHER'::text) STORED,
    discount_type text DEFAULT 'PERCENT'::text NOT NULL,
    discount_amount numeric(18,0),
    CONSTRAINT vouchers_check CHECK ((((discount_type = 'PERCENT'::text) AND (discount_amount IS NULL)) OR ((discount_type = 'FIXED'::text) AND (discount_amount IS NOT NULL) AND ((discount_percent)::numeric = (0)::numeric)))),
    CONSTRAINT vouchers_code_length CHECK (((length(btrim(code)) >= 1) AND (length(btrim(code)) <= 255))),
    CONSTRAINT vouchers_discount_amount_check CHECK ((discount_amount >= (0)::numeric)),
    CONSTRAINT vouchers_discount_type_check CHECK ((discount_type = ANY (ARRAY['PERCENT'::text, 'FIXED'::text]))),
    CONSTRAINT vouchers_max_uses_check CHECK ((max_uses >= 0)),
    CONSTRAINT vouchers_per_customer_limit_check CHECK ((per_customer_limit >= 0)),
    CONSTRAINT vouchers_status_check CHECK ((status = ANY (ARRAY['ACTIVE'::text, 'INACTIVE'::text])))
);


--
-- Name: api_promotions; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.api_promotions AS
 SELECT id,
    code,
    name,
    description,
    starts_at,
    ends_at,
    status,
    created_at,
    updated_at,
    version,
    (EXISTS ( SELECT 1
           FROM (((public.promotion_usage u
             LEFT JOIN public.product_promotion_rules pr ON ((pr.id = u.product_rule_id)))
             LEFT JOIN public.order_promotion_rules r ON ((r.id = u.order_rule_id)))
             LEFT JOIN public.vouchers v ON ((v.id = u.voucher_id)))
          WHERE ((u.promotion_id = p.id) OR (pr.promotion_id = p.id) OR (r.promotion_id = p.id) OR (v.promotion_id = p.id)))) AS has_usage,
    type,
    (EXISTS ( SELECT 1
           FROM public.product_promotion_rules
          WHERE (product_promotion_rules.promotion_id = p.id)
        UNION ALL
         SELECT 1
           FROM public.order_promotion_rules
          WHERE (order_promotion_rules.promotion_id = p.id)
        UNION ALL
         SELECT 1
           FROM public.vouchers
          WHERE (vouchers.promotion_id = p.id))) AS has_conditions,
    max_uses,
    ( SELECT (count(DISTINCT d.order_id))::integer AS count
           FROM (public.order_discounts d
             JOIN public.orders o ON ((o.id = d.order_id)))
          WHERE ((d.promotion_id = p.id) AND (o.status <> 'CANCELLED'::text))) AS committed_uses
   FROM public.promotions p;


--
-- Name: api_public_banners; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.api_public_banners AS
 SELECT b.id,
    b.code,
    b.title,
    b.subtitle,
    b.link_url,
    b.sort_order,
    b.status,
    b.created_at,
    m.url AS image_url
   FROM (public.banners b
     JOIN public.media_assets m ON ((m.id = b.media_id)))
  WHERE (b.status = 'ACTIVE'::text);


--
-- Name: categories; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.categories (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code text DEFAULT public.halora_code('LSP'::text) NOT NULL,
    name text NOT NULL,
    description text,
    status text DEFAULT 'ACTIVE'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    CONSTRAINT categories_business_code_format CHECK ((code ~ '^LSP[0-9]{2,}$'::text)),
    CONSTRAINT categories_status_check CHECK ((status = ANY (ARRAY['ACTIVE'::text, 'INACTIVE'::text])))
);


--
-- Name: TABLE categories; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.categories IS 'Loại sản phẩm';


--
-- Name: api_public_products; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.api_public_products AS
 SELECT p.id,
    p.code,
    p.name,
    p.slug,
    p.category_id,
    c.name AS category_name,
    p.brand_id,
    b.name AS brand_name,
    p.is_featured,
    p.created_at,
    COALESCE(( SELECT m.url
           FROM public.media_assets m
          WHERE (m.id = p.thumbnail_media_id)), ( SELECT i.url
           FROM public.api_images i
          WHERE (i.product_id = p.id)
          ORDER BY i.sort_order, i.id
         LIMIT 1)) AS thumbnail_url,
    ( SELECT (min((v.sale_price)::numeric))::numeric(18,0) AS min
           FROM public.product_variants v
          WHERE ((v.product_id = p.id) AND (v.status = 'ACTIVE'::text))) AS price_from
   FROM ((public.products p
     JOIN public.categories c ON ((c.id = p.category_id)))
     JOIN public.brands b ON ((b.id = p.brand_id)))
  WHERE ((p.status = 'ACTIVE'::text) AND (c.status = 'ACTIVE'::text) AND (b.status = 'ACTIVE'::text));


--
-- Name: role_permissions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.role_permissions (
    role_id uuid NOT NULL,
    permission_id uuid NOT NULL
);


--
-- Name: api_roles; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.api_roles AS
 SELECT id,
    code,
    name,
    description,
    created_at,
    updated_at,
    version,
    COALESCE(( SELECT array_agg(rp.permission_id ORDER BY rp.permission_id) AS array_agg
           FROM public.role_permissions rp
          WHERE (rp.role_id = r.id)), '{}'::uuid[]) AS permission_ids
   FROM public.roles r;


--
-- Name: supplier_variants; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.supplier_variants (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    supplier_id uuid NOT NULL,
    variant_id uuid NOT NULL,
    quoted_cost_price public.money_vnd NOT NULL,
    status text DEFAULT 'ACTIVE'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    CONSTRAINT supplier_variants_status_check CHECK ((status = ANY (ARRAY['ACTIVE'::text, 'INACTIVE'::text])))
);


--
-- Name: api_supplier_variants; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.api_supplier_variants AS
 SELECT s.id,
    s.supplier_id,
    s.variant_id,
    s.quoted_cost_price,
    s.status,
    s.created_at,
    s.updated_at,
    s.version,
    p.name AS product_name,
    v.name AS variant_name,
    v.sku
   FROM ((public.supplier_variants s
     JOIN public.product_variants v ON ((v.id = s.variant_id)))
     JOIN public.products p ON ((p.id = v.product_id)));


--
-- Name: api_variants; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.api_variants AS
 SELECT v.id,
    v.product_id,
    v.sku,
    v.name,
    v.color,
    v.volume_ml,
    v.weight_grams,
    v.sale_price,
    v.reference_cost_price,
    v.low_stock_threshold,
    v.status,
    v.created_at,
    v.updated_at,
    v.version,
    COALESCE(b.stock_quantity, 0) AS stock_quantity
   FROM (public.product_variants v
     LEFT JOIN public.inventory_balances b ON ((b.variant_id = v.id)));


--
-- Name: voucher_redemptions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.voucher_redemptions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    voucher_id uuid NOT NULL,
    order_id uuid NOT NULL,
    customer_id uuid NOT NULL,
    status text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT voucher_redemptions_status_check CHECK ((status = ANY (ARRAY['HELD'::text, 'USED'::text, 'RELEASED'::text])))
);


--
-- Name: api_vouchers; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.api_vouchers AS
 SELECT id,
    promotion_id,
    code,
    discount_percent,
    min_order_amount,
    max_discount_amount,
    max_uses,
    per_customer_limit,
    status,
    created_at,
    updated_at,
    version,
    ( SELECT (count(*))::integer AS count
           FROM public.voucher_redemptions r
          WHERE ((r.voucher_id = v.id) AND (r.status = 'USED'::text))) AS used_count,
    ( SELECT (count(*))::integer AS count
           FROM public.voucher_redemptions r
          WHERE ((r.voucher_id = v.id) AND (r.status = 'HELD'::text))) AS reserved_count,
    (EXISTS ( SELECT 1
           FROM public.promotion_usage u
          WHERE (u.voucher_id = v.id))) AS has_usage,
    discount_type,
    discount_amount
   FROM public.vouchers v;


--
-- Name: audit_logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.audit_logs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    account_id uuid,
    employee_id uuid,
    performed_by_name text,
    action text NOT NULL,
    entity_type text NOT NULL,
    entity_id uuid,
    request_id text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: auth_sessions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.auth_sessions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    account_id uuid NOT NULL,
    refresh_token_hash text NOT NULL,
    previous_token_hash text,
    expires_at timestamp with time zone NOT NULL,
    revoked_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: business_code_counters; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.business_code_counters (
    prefix text NOT NULL,
    last_value bigint NOT NULL,
    CONSTRAINT business_code_counters_last_value_check CHECK ((last_value >= 0)),
    CONSTRAINT business_code_counters_prefix_check CHECK ((prefix ~ '^[A-Z]{2,6}$'::text))
);


--
-- Name: business_code_sequence; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.business_code_sequence
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: cart_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cart_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    cart_id uuid NOT NULL,
    product_id uuid NOT NULL,
    variant_id uuid NOT NULL,
    quantity integer NOT NULL,
    CONSTRAINT cart_items_quantity_check CHECK (((quantity > 0) AND (quantity <= 1000000)))
);


--
-- Name: carts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.carts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    customer_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    version integer DEFAULT 1 NOT NULL
);


--
-- Name: customer_addresses; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.customer_addresses (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    customer_id uuid NOT NULL,
    recipient_name text NOT NULL,
    recipient_phone text NOT NULL,
    address_line text NOT NULL,
    province_name text NOT NULL,
    ward_name text NOT NULL,
    is_default boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    version integer DEFAULT 1 NOT NULL
);


--
-- Name: goods_receipt_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.goods_receipt_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    receipt_id uuid NOT NULL,
    supplier_id uuid NOT NULL,
    product_id uuid NOT NULL,
    variant_id uuid NOT NULL,
    product_name text NOT NULL,
    variant_name text NOT NULL,
    sku text NOT NULL,
    quantity integer NOT NULL,
    unit_cost public.money_vnd NOT NULL,
    line_total public.money_vnd NOT NULL,
    CONSTRAINT goods_receipt_items_check CHECK (((line_total)::numeric = ((quantity)::numeric * (unit_cost)::numeric))),
    CONSTRAINT goods_receipt_items_quantity_check CHECK (((quantity > 0) AND (quantity <= 1000000)))
);


--
-- Name: goods_receipts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.goods_receipts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    receipt_code text DEFAULT public.halora_code('PN'::text) NOT NULL,
    supplier_id uuid NOT NULL,
    supplier_name text NOT NULL,
    employee_id uuid NOT NULL,
    employee_name text NOT NULL,
    received_at timestamp with time zone NOT NULL,
    posted_at timestamp with time zone,
    status text DEFAULT 'DRAFT'::text NOT NULL,
    note text,
    total_amount public.money_vnd DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    CONSTRAINT goods_receipts_business_code_format CHECK ((receipt_code ~ '^PN[0-9]{2,}$'::text)),
    CONSTRAINT goods_receipts_status_check CHECK ((status = ANY (ARRAY['DRAFT'::text, 'POSTED'::text, 'CANCELLED'::text])))
);


--
-- Name: idempotency_keys; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.idempotency_keys (
    account_id uuid NOT NULL,
    key uuid NOT NULL,
    fingerprint text NOT NULL,
    response_body jsonb NOT NULL,
    status_code integer NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: TABLE idempotency_keys; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.idempotency_keys IS 'Kết quả thao tác đã commit, khóa duy nhất theo tài khoản và Idempotency-Key';


--
-- Name: inventory_adjustment_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.inventory_adjustment_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    adjustment_id uuid NOT NULL,
    variant_id uuid NOT NULL,
    product_name text NOT NULL,
    variant_name text NOT NULL,
    sku text NOT NULL,
    quantity_delta integer NOT NULL,
    CONSTRAINT inventory_adjustment_items_quantity_delta_check CHECK (((quantity_delta <> 0) AND ((quantity_delta >= '-1000000'::integer) AND (quantity_delta <= 1000000))))
);


--
-- Name: inventory_adjustments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.inventory_adjustments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    adjustment_code text DEFAULT public.halora_code('DC'::text) NOT NULL,
    employee_id uuid NOT NULL,
    employee_name text NOT NULL,
    reason text NOT NULL,
    status text DEFAULT 'DRAFT'::text NOT NULL,
    posted_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    CONSTRAINT inventory_adjustments_business_code_format CHECK ((adjustment_code ~ '^DC[0-9]{2,}$'::text)),
    CONSTRAINT inventory_adjustments_status_check CHECK ((status = ANY (ARRAY['DRAFT'::text, 'POSTED'::text, 'CANCELLED'::text])))
);


--
-- Name: invoice_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.invoice_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    invoice_id uuid NOT NULL,
    product_id uuid NOT NULL,
    variant_id uuid NOT NULL,
    product_name text NOT NULL,
    variant_name text NOT NULL,
    sku text NOT NULL,
    quantity integer NOT NULL,
    unit_price public.money_vnd NOT NULL,
    line_total public.money_vnd NOT NULL,
    CONSTRAINT invoice_items_check CHECK (((line_total)::numeric = ((quantity)::numeric * (unit_price)::numeric))),
    CONSTRAINT invoice_items_quantity_check CHECK ((quantity > 0))
);


--
-- Name: invoices; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.invoices (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    invoice_code text DEFAULT public.halora_code('HD'::text) NOT NULL,
    order_id uuid NOT NULL,
    order_code text NOT NULL,
    employee_id uuid NOT NULL,
    employee_name text NOT NULL,
    status text DEFAULT 'DRAFT'::text NOT NULL,
    issued_at timestamp with time zone,
    note text,
    total_amount public.money_vnd DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    CONSTRAINT invoices_business_code_format CHECK ((invoice_code ~ '^HD[0-9]{2,}$'::text)),
    CONSTRAINT invoices_status_check CHECK ((status = ANY (ARRAY['DRAFT'::text, 'POSTED'::text, 'CANCELLED'::text])))
);


--
-- Name: TABLE invoices; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.invoices IS 'Tổng giá gốc dòng hàng; ưu đãi và phí giao hàng theo dõi tại đơn';


--
-- Name: order_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.order_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    order_id uuid NOT NULL,
    product_id uuid NOT NULL,
    variant_id uuid NOT NULL,
    product_name text NOT NULL,
    variant_name text NOT NULL,
    sku text NOT NULL,
    thumbnail_url text,
    quantity integer NOT NULL,
    unit_price public.money_vnd NOT NULL,
    line_subtotal public.money_vnd NOT NULL,
    product_discount_amount public.money_vnd NOT NULL,
    line_total public.money_vnd NOT NULL,
    product_promotion_rule_id uuid,
    CONSTRAINT order_items_check CHECK (((line_subtotal)::numeric = ((quantity)::numeric * (unit_price)::numeric))),
    CONSTRAINT order_items_check1 CHECK (((line_total)::numeric = ((line_subtotal)::numeric - (product_discount_amount)::numeric))),
    CONSTRAINT order_items_quantity_check CHECK (((quantity > 0) AND (quantity <= 1000000)))
);


--
-- Name: order_status_history; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.order_status_history (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    order_id uuid NOT NULL,
    from_status text,
    to_status text NOT NULL,
    note text,
    account_id uuid NOT NULL,
    performed_by_name text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: password_reset_tokens; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.password_reset_tokens (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    account_id uuid NOT NULL,
    token_hash text NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    used_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: permissions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.permissions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code text NOT NULL,
    name text NOT NULL,
    description text NOT NULL
);


--
-- Name: pgmigrations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pgmigrations (
    id integer NOT NULL,
    name character varying(255) NOT NULL,
    run_on timestamp without time zone NOT NULL
);


--
-- Name: pgmigrations_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.pgmigrations_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: pgmigrations_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.pgmigrations_id_seq OWNED BY public.pgmigrations.id;


--
-- Name: stock_movements; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.stock_movements (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    variant_id uuid NOT NULL,
    sku text NOT NULL,
    type text NOT NULL,
    quantity_delta integer NOT NULL,
    quantity_after integer NOT NULL,
    source_type text NOT NULL,
    source_id uuid NOT NULL,
    account_id uuid NOT NULL,
    performed_by_name text NOT NULL,
    note text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT stock_movements_quantity_after_check CHECK ((quantity_after >= 0)),
    CONSTRAINT stock_movements_quantity_delta_check CHECK ((quantity_delta <> 0)),
    CONSTRAINT stock_movements_type_check CHECK ((type = ANY (ARRAY['RECEIPT'::text, 'SALE'::text, 'CANCELLATION'::text, 'ADJUSTMENT'::text])))
);


--
-- Name: TABLE stock_movements; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.stock_movements IS 'Bút toán kho ghi tại lúc xác nhận, không ghi lùi theo ngày chứng từ';


--
-- Name: suppliers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.suppliers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code text DEFAULT public.halora_code('NCC'::text) NOT NULL,
    name text NOT NULL,
    contact_name text NOT NULL,
    phone text NOT NULL,
    email text NOT NULL,
    address text NOT NULL,
    status text DEFAULT 'ACTIVE'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    CONSTRAINT suppliers_business_code_format CHECK ((code ~ '^NCC[0-9]{2,}$'::text)),
    CONSTRAINT suppliers_status_check CHECK ((status = ANY (ARRAY['ACTIVE'::text, 'INACTIVE'::text])))
);


--
-- Name: pgmigrations id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pgmigrations ALTER COLUMN id SET DEFAULT nextval('public.pgmigrations_id_seq'::regclass);


--
-- Data for Name: accounts; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.accounts VALUES ('f2aa7748-e7cd-497e-8bab-dfb8d3429908', 'STAFF', 'admin', 'admin-6531d2e7@halora.test', '$argon2id$v=19$m=19456,t=2,p=1$/tzDzwo0CZsiZPG8V38fCA$QzFxYmTcbAFfEcMzkfmLh0dXXw9hEVJC6RFnVvPtjZs', 'ACTIVE', 1, '2026-10-18 09:30:32.596207+00', '2026-10-18 09:30:32.596207+00', 1, 'TK01');
INSERT INTO public.accounts VALUES ('c6ff3bf8-9f56-4654-b94e-dcf48eb465af', 'CUSTOMER', 'abc', 'anhxuan67890@gmail.com', '$argon2id$v=19$m=19456,t=2,p=1$Qf5FT9FCePZIOryKqMp4DQ$OAaxWZGc1vdJY3Yab+Ew8/huLtB0yBq6vqLKDp2BuZ8', 'ACTIVE', 1, '2026-10-19 07:34:11.969809+00', '2026-10-19 07:34:11.969809+00', 1, 'TK02');
INSERT INTO public.accounts VALUES ('57ac37a3-4fdb-483a-b7e3-892d0b47664e', 'STAFF', 'xyz', 'xyz@gmail.com', '$argon2id$v=19$m=19456,t=2,p=1$DHEyYLlLnGrla4tv0LjkaQ$XVjKUXqYuN5FCI1R57U+KZfvW5Ax3UG5v/n1sX0LM1M', 'ACTIVE', 1, '2026-10-19 08:21:20.231583+00', '2026-10-19 08:21:20.231583+00', 1, 'TK03');


--
-- Data for Name: audit_logs; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.audit_logs VALUES ('d09e1c8e-f605-4311-953d-fe56794fed42', 'f2aa7748-e7cd-497e-8bab-dfb8d3429908', '232c2ae1-cde5-4339-a2dd-8208ccfddfd6', 'Quản trị Halora 6531d2e7', 'LOGIN', 'account', 'f2aa7748-e7cd-497e-8bab-dfb8d3429908', 'ebb524dc-79af-4227-a349-eb2b1efcb420', '2026-10-18 09:30:53.876013+00');
INSERT INTO public.audit_logs VALUES ('250eda8f-06a5-484c-ba0b-5d96d7d78848', 'f2aa7748-e7cd-497e-8bab-dfb8d3429908', '232c2ae1-cde5-4339-a2dd-8208ccfddfd6', 'Quản trị Halora 6531d2e7', 'LOGIN', 'account', 'f2aa7748-e7cd-497e-8bab-dfb8d3429908', 'b7f270d7-24ed-4ea0-a834-e5965e08dfef', '2026-10-18 09:31:47.094342+00');
INSERT INTO public.audit_logs VALUES ('ed40cc6d-d861-4e75-9782-525a78519e1f', 'f2aa7748-e7cd-497e-8bab-dfb8d3429908', '232c2ae1-cde5-4339-a2dd-8208ccfddfd6', 'Quản trị Halora 6531d2e7', 'CREATE', 'suppliers', '919397c2-4150-4e0c-a6da-b32a0fd782d6', 'c08e49da-c7f1-4644-81a0-26bef7920f34', '2026-10-19 06:47:46.082483+00');
INSERT INTO public.audit_logs VALUES ('f9558587-392b-4edd-a8dd-d24bead0606a', 'f2aa7748-e7cd-497e-8bab-dfb8d3429908', '232c2ae1-cde5-4339-a2dd-8208ccfddfd6', 'Quản trị Halora 6531d2e7', 'CREATE', 'categories', '663fea84-0cb9-4dbc-8bdd-72bf01473073', '5661c24c-162f-457a-954f-07ef680ca9bd', '2026-10-19 06:55:25.062639+00');
INSERT INTO public.audit_logs VALUES ('f069befa-d0f6-4f1b-8a84-e45d091f96f0', 'f2aa7748-e7cd-497e-8bab-dfb8d3429908', '232c2ae1-cde5-4339-a2dd-8208ccfddfd6', 'Quản trị Halora 6531d2e7', 'CREATE', 'categories', 'fb998eb2-6025-4a0a-b328-70cee57e60ce', '23095fb0-bad3-4ce6-8292-183fbbc3d428', '2026-10-19 06:56:17.801652+00');
INSERT INTO public.audit_logs VALUES ('894555a9-f9f3-4a35-8c8f-4b4ece7521aa', 'f2aa7748-e7cd-497e-8bab-dfb8d3429908', '232c2ae1-cde5-4339-a2dd-8208ccfddfd6', 'Quản trị Halora 6531d2e7', 'CREATE', 'categories', '0fa87ee7-4a20-4e18-84fb-005569410fda', 'e5221bab-4b56-4540-afa0-daa80d3d8815', '2026-10-19 06:56:58.665208+00');
INSERT INTO public.audit_logs VALUES ('83bdef2b-5fc1-418b-81bf-4d807f2604ad', 'f2aa7748-e7cd-497e-8bab-dfb8d3429908', '232c2ae1-cde5-4339-a2dd-8208ccfddfd6', 'Quản trị Halora 6531d2e7', 'CREATE', 'categories', 'e699d225-639a-4a5e-b9f9-08d6008350d6', 'dc01969e-bf75-4d0a-b713-dfaab41b0736', '2026-10-19 06:57:29.288404+00');
INSERT INTO public.audit_logs VALUES ('77ac5ee9-7fcf-4b61-9ff5-7141a2043684', 'f2aa7748-e7cd-497e-8bab-dfb8d3429908', '232c2ae1-cde5-4339-a2dd-8208ccfddfd6', 'Quản trị Halora 6531d2e7', 'CREATE', 'categories', '2ce047f9-815b-4ed7-acc9-16a490886de2', '1675a17b-919d-4d29-bf87-21315b71a018', '2026-10-19 06:58:08.881326+00');
INSERT INTO public.audit_logs VALUES ('fafc24a1-11e3-498c-9579-37d341397226', 'f2aa7748-e7cd-497e-8bab-dfb8d3429908', '232c2ae1-cde5-4339-a2dd-8208ccfddfd6', 'Quản trị Halora 6531d2e7', 'CREATE', 'categories', '70e5377b-1c09-40c4-8af4-98be87bc4f7b', '8ee986c9-4547-4f4d-be44-dafaa12193e2', '2026-10-19 06:58:38.820357+00');
INSERT INTO public.audit_logs VALUES ('62d90d87-bb82-452c-91e4-21e7b41e10ce', 'f2aa7748-e7cd-497e-8bab-dfb8d3429908', '232c2ae1-cde5-4339-a2dd-8208ccfddfd6', 'Quản trị Halora 6531d2e7', 'CREATE', 'categories', '0e1bd420-b7d7-4026-90be-f471617d73bb', 'a782dac5-94e8-4d8a-896f-9081d109d883', '2026-10-19 06:59:08.022404+00');
INSERT INTO public.audit_logs VALUES ('f061a4c2-b6cb-4f3a-80a9-5ed1590cc4e7', 'f2aa7748-e7cd-497e-8bab-dfb8d3429908', '232c2ae1-cde5-4339-a2dd-8208ccfddfd6', 'Quản trị Halora 6531d2e7', 'CREATE', 'brands', '3b725870-36f8-4ffb-ba2a-e6991f330821', 'e6d6871d-3521-42ab-b624-9643e9c6ca84', '2026-10-19 07:00:53.805986+00');
INSERT INTO public.audit_logs VALUES ('bae0a3f3-e130-49ef-a7d7-b3607de5020b', 'f2aa7748-e7cd-497e-8bab-dfb8d3429908', '232c2ae1-cde5-4339-a2dd-8208ccfddfd6', 'Quản trị Halora 6531d2e7', 'CREATE', 'brands', '6ab7e847-7377-483d-be15-ecfd771a938c', 'acb89674-882b-4885-a9b5-d2b47da9104b', '2026-10-19 07:01:46.495872+00');
INSERT INTO public.audit_logs VALUES ('88dfa01a-379c-4704-8a54-2c0bc66dd4b1', 'f2aa7748-e7cd-497e-8bab-dfb8d3429908', '232c2ae1-cde5-4339-a2dd-8208ccfddfd6', 'Quản trị Halora 6531d2e7', 'CREATE', 'brands', '1ec49b60-29a2-4787-8688-a4971788610c', '33544381-5e0d-41aa-93f4-dcd99d397b9f', '2026-10-19 07:03:47.043828+00');
INSERT INTO public.audit_logs VALUES ('4543ef84-dc00-4f48-89c8-0d08fea42f79', 'f2aa7748-e7cd-497e-8bab-dfb8d3429908', '232c2ae1-cde5-4339-a2dd-8208ccfddfd6', 'Quản trị Halora 6531d2e7', 'CREATE', 'brands', '23cbeade-d559-4e35-aab0-b47e80f4e6e8', 'f3c42fa2-bd63-444d-b82a-db7d20497e60', '2026-10-19 07:05:14.725731+00');
INSERT INTO public.audit_logs VALUES ('3232ada3-b65a-47fe-b61c-03bec57dce80', 'f2aa7748-e7cd-497e-8bab-dfb8d3429908', '232c2ae1-cde5-4339-a2dd-8208ccfddfd6', 'Quản trị Halora 6531d2e7', 'CREATE', 'brands', 'fa40bfd2-f008-40fb-8219-c9831b3aa4da', 'a254a106-c9d2-4e5b-afbd-b92c63dae3a8', '2026-10-19 07:06:15.588708+00');
INSERT INTO public.audit_logs VALUES ('098dbd79-4ff3-4a05-9dbb-87c34c7787a7', 'f2aa7748-e7cd-497e-8bab-dfb8d3429908', '232c2ae1-cde5-4339-a2dd-8208ccfddfd6', 'Quản trị Halora 6531d2e7', 'CREATE', 'brands', '298a6951-b9d3-4292-bded-e8fa377f599b', '631114ae-f76f-4e24-b01a-1d831cbc00f0', '2026-10-19 07:08:05.528239+00');
INSERT INTO public.audit_logs VALUES ('9142fbcf-1509-4098-9c2e-0a9713d85758', 'f2aa7748-e7cd-497e-8bab-dfb8d3429908', '232c2ae1-cde5-4339-a2dd-8208ccfddfd6', 'Quản trị Halora 6531d2e7', 'CREATE', 'products', '02e1f91a-6fa3-4200-9bcc-f7aa54c7c217', 'a7b90259-0bb8-4817-be2c-b7f7ec97deb7', '2026-10-19 07:11:13.753205+00');
INSERT INTO public.audit_logs VALUES ('1f30fd73-371b-4b58-907b-8c43f57ccfd0', 'f2aa7748-e7cd-497e-8bab-dfb8d3429908', '232c2ae1-cde5-4339-a2dd-8208ccfddfd6', 'Quản trị Halora 6531d2e7', 'CREATE', 'products', '91976092-3d19-4fdc-aad0-26b29123f363', '72e3fd13-5a55-4301-a323-dc8514e246b2', '2026-10-19 07:16:31.166612+00');
INSERT INTO public.audit_logs VALUES ('6fe8fbf6-509d-4893-b06b-068fdfc28052', 'f2aa7748-e7cd-497e-8bab-dfb8d3429908', '232c2ae1-cde5-4339-a2dd-8208ccfddfd6', 'Quản trị Halora 6531d2e7', 'SET_THUMBNAIL', 'products', '91976092-3d19-4fdc-aad0-26b29123f363', NULL, '2026-10-19 07:17:31.158364+00');
INSERT INTO public.audit_logs VALUES ('053dc02b-fc83-4c4a-ad1c-1f8c8f9e915e', 'f2aa7748-e7cd-497e-8bab-dfb8d3429908', '232c2ae1-cde5-4339-a2dd-8208ccfddfd6', 'Quản trị Halora 6531d2e7', 'CREATE', 'product_variants', '8c7318fb-5a7e-4981-bf1e-0bbb48d8a68c', '4e18666c-ddca-4d88-81a9-5be94b0bb828', '2026-10-19 07:32:20.702106+00');
INSERT INTO public.audit_logs VALUES ('122e52e4-5c20-49f8-b4b5-697965e978c5', 'c6ff3bf8-9f56-4654-b94e-dcf48eb465af', NULL, 'Abc', 'LOGIN', 'account', 'c6ff3bf8-9f56-4654-b94e-dcf48eb465af', '41a6f17f-57ea-4bed-bb89-42f3198d25b3', '2026-10-19 07:34:12.066042+00');
INSERT INTO public.audit_logs VALUES ('b29d417d-6892-4327-a339-2dc98492f8ab', 'f2aa7748-e7cd-497e-8bab-dfb8d3429908', '232c2ae1-cde5-4339-a2dd-8208ccfddfd6', 'Quản trị Halora 6531d2e7', 'CREATE_ACCOUNT', 'account', '57ac37a3-4fdb-483a-b7e3-892d0b47664e', NULL, '2026-10-19 08:21:20.231583+00');
INSERT INTO public.audit_logs VALUES ('1a15eb40-4bcb-4dfe-b7f3-c3e31de6fbb5', 'f2aa7748-e7cd-497e-8bab-dfb8d3429908', '232c2ae1-cde5-4339-a2dd-8208ccfddfd6', 'Quản trị Halora 6531d2e7', 'UPDATE', 'employees', '232c2ae1-cde5-4339-a2dd-8208ccfddfd6', '712f4306-5bf2-4f5a-97f7-f86c900608cf', '2026-10-19 08:21:49.784911+00');
INSERT INTO public.audit_logs VALUES ('852f316e-b906-4b87-aa93-3ff062f8e886', 'f2aa7748-e7cd-497e-8bab-dfb8d3429908', '232c2ae1-cde5-4339-a2dd-8208ccfddfd6', 'Admin Halora', 'CREATE', 'product_variants', '928bb1b4-725f-4239-8f05-16a83031deb2', 'ee0620c6-f62a-456b-a380-353f0507c2cb', '2026-10-19 08:44:21.460106+00');
INSERT INTO public.audit_logs VALUES ('c65bfeb1-a1dc-4857-ba6a-981f1e06f7f1', 'f2aa7748-e7cd-497e-8bab-dfb8d3429908', '232c2ae1-cde5-4339-a2dd-8208ccfddfd6', 'Admin Halora', 'CREATE', 'supplier_variants', 'b39d75e8-6810-4045-a13c-5ca3eb304a6d', 'd2b62745-ed3b-4e52-8c63-e74d3bc7c1e2', '2026-10-19 09:29:08.279662+00');
INSERT INTO public.audit_logs VALUES ('819090ea-0b79-4ae8-a333-61c794e1d13d', 'f2aa7748-e7cd-497e-8bab-dfb8d3429908', '232c2ae1-cde5-4339-a2dd-8208ccfddfd6', 'Admin Halora', 'CREATE', 'goods_receipts', 'b1d4cd87-21af-47bb-9a1b-0b3acb75b3eb', NULL, '2026-10-19 09:30:12.216036+00');
INSERT INTO public.audit_logs VALUES ('7389f72d-c6b7-4711-b960-2c9bc7a6a6b6', 'f2aa7748-e7cd-497e-8bab-dfb8d3429908', '232c2ae1-cde5-4339-a2dd-8208ccfddfd6', 'Admin Halora', 'POST', 'goods_receipts', 'b1d4cd87-21af-47bb-9a1b-0b3acb75b3eb', NULL, '2026-10-19 09:38:44.989018+00');
INSERT INTO public.audit_logs VALUES ('2ea0caa3-ba9f-46da-be6b-6c9eb1c4e37e', 'f2aa7748-e7cd-497e-8bab-dfb8d3429908', '232c2ae1-cde5-4339-a2dd-8208ccfddfd6', 'Admin Halora', 'CREATE', 'banners', 'd42b28cc-9c6f-4f13-96ee-7881999757b6', 'c3e86cd8-19b7-43a0-80ae-d664d812db34', '2026-10-20 00:50:19.419495+00');
INSERT INTO public.audit_logs VALUES ('112178f1-fb4b-458c-85f1-1a1432fefc59', 'f2aa7748-e7cd-497e-8bab-dfb8d3429908', '232c2ae1-cde5-4339-a2dd-8208ccfddfd6', 'Admin Halora', 'CREATE', 'product_variants', '3f96b64e-924e-4b02-8766-e9a2175b2911', '35374291-bbec-47f9-9cf0-3ff820267949', '2026-10-20 00:58:30.654316+00');
INSERT INTO public.audit_logs VALUES ('ce560bfa-523b-4517-b7cb-2685073d35e7', 'f2aa7748-e7cd-497e-8bab-dfb8d3429908', '232c2ae1-cde5-4339-a2dd-8208ccfddfd6', 'Admin Halora', 'CREATE', 'products', 'e61c4d5c-7a44-4d9c-9563-2a40572f9bbb', '35374291-bbec-47f9-9cf0-3ff820267949', '2026-10-20 00:58:30.654316+00');
INSERT INTO public.audit_logs VALUES ('f9d797cf-aeda-4c8e-92c2-7c4db6c0319c', 'f2aa7748-e7cd-497e-8bab-dfb8d3429908', '232c2ae1-cde5-4339-a2dd-8208ccfddfd6', 'Admin Halora', 'UPDATE', 'products', 'e61c4d5c-7a44-4d9c-9563-2a40572f9bbb', '8d88bd13-0de6-45fc-845a-60383bfa1cf1', '2026-10-20 00:59:21.509495+00');
INSERT INTO public.audit_logs VALUES ('f92b9ddd-d870-4693-b6ba-01ecd24a1b7e', 'f2aa7748-e7cd-497e-8bab-dfb8d3429908', '232c2ae1-cde5-4339-a2dd-8208ccfddfd6', 'Admin Halora', 'CREATE', 'suppliers', '3460159d-7df7-4bd6-b34e-f2e46e387286', 'ce256ff1-96b9-4d00-97da-621deb804ff0', '2026-10-20 01:00:46.036782+00');
INSERT INTO public.audit_logs VALUES ('c2078cf2-2cf0-432c-b0b5-4c0d76ba31c2', 'f2aa7748-e7cd-497e-8bab-dfb8d3429908', '232c2ae1-cde5-4339-a2dd-8208ccfddfd6', 'Admin Halora', 'CREATE', 'supplier_variants', '19e6e200-69a3-4b2b-b7bb-f566a6871237', '96fcc3d0-36df-48fa-b8b1-2b9d80d5abcf', '2026-10-20 01:01:05.012706+00');
INSERT INTO public.audit_logs VALUES ('2d1b0ce5-3dee-45a4-a680-40e7dd1f083e', 'f2aa7748-e7cd-497e-8bab-dfb8d3429908', '232c2ae1-cde5-4339-a2dd-8208ccfddfd6', 'Admin Halora', 'CREATE', 'goods_receipts', '3f471bb6-ff7f-4f42-80f9-4f90e16ce3f6', NULL, '2026-10-20 01:01:34.006662+00');
INSERT INTO public.audit_logs VALUES ('418553d8-026b-4b5c-a900-42a2f1ee400b', 'f2aa7748-e7cd-497e-8bab-dfb8d3429908', '232c2ae1-cde5-4339-a2dd-8208ccfddfd6', 'Admin Halora', 'POST', 'goods_receipts', '3f471bb6-ff7f-4f42-80f9-4f90e16ce3f6', NULL, '2026-10-20 01:01:51.843235+00');
INSERT INTO public.audit_logs VALUES ('e8a861fd-47f2-4ae2-a9f1-b51c2a014164', 'f2aa7748-e7cd-497e-8bab-dfb8d3429908', '232c2ae1-cde5-4339-a2dd-8208ccfddfd6', 'Admin Halora', 'UPDATE', 'products', 'e61c4d5c-7a44-4d9c-9563-2a40572f9bbb', '2aba41e9-02f0-4848-8cf1-d448168620ac', '2026-10-20 01:04:24.942422+00');
INSERT INTO public.audit_logs VALUES ('0b8542eb-97b2-4ae2-b200-96a3b89cbecd', 'c6ff3bf8-9f56-4654-b94e-dcf48eb465af', NULL, 'Abc', 'LOGIN', 'account', 'c6ff3bf8-9f56-4654-b94e-dcf48eb465af', 'da096aeb-eb25-4b54-b9d8-7091eeb0f7c6', '2026-10-20 01:04:57.065414+00');
INSERT INTO public.audit_logs VALUES ('72bf5847-d949-4f9d-98f2-e94ca1fff4ba', 'c6ff3bf8-9f56-4654-b94e-dcf48eb465af', NULL, 'Abc', 'PENDING_CONFIRMATION', 'orders', '074912d5-4f9a-449b-9089-6c88cde16f0d', '2fd69d30-c1e3-4f51-9926-fd14f125a1a9', '2026-10-20 01:06:29.264433+00');
INSERT INTO public.audit_logs VALUES ('a8f5803b-5fab-43e9-8744-8c5dcb24c72c', 'c6ff3bf8-9f56-4654-b94e-dcf48eb465af', NULL, 'Abc', 'CANCELLED', 'orders', '074912d5-4f9a-449b-9089-6c88cde16f0d', 'a66fd8ef-b0e2-4ab7-b0ea-42960d919b77', '2026-10-20 01:06:38.72892+00');
INSERT INTO public.audit_logs VALUES ('7422533b-99fe-4a53-a84d-03d99f3b8562', 'f2aa7748-e7cd-497e-8bab-dfb8d3429908', '232c2ae1-cde5-4339-a2dd-8208ccfddfd6', 'Admin Halora', 'CREATE', 'promotions', 'beb88f35-d77a-4a00-92e1-7e5b88e1a3fc', 'af5e30ee-9bdb-4237-a79d-c9f756ef7e4f', '2026-10-20 01:15:56.007997+00');
INSERT INTO public.audit_logs VALUES ('69f0b315-b121-465b-a53f-c699d89f245f', 'f2aa7748-e7cd-497e-8bab-dfb8d3429908', '232c2ae1-cde5-4339-a2dd-8208ccfddfd6', 'Admin Halora', 'CREATE', 'order_promotion_rules', 'd4dfdd5a-d350-4680-a646-4f9baaace95e', '6e81068a-d8b1-4b4e-a875-2d22e91329d0', '2026-10-20 01:15:56.05794+00');
INSERT INTO public.audit_logs VALUES ('359a902b-a536-49b3-801d-40f557a6975d', 'f2aa7748-e7cd-497e-8bab-dfb8d3429908', '232c2ae1-cde5-4339-a2dd-8208ccfddfd6', 'Admin Halora', 'UPDATE', 'promotions', 'beb88f35-d77a-4a00-92e1-7e5b88e1a3fc', 'a5a90c19-ceb9-4e45-85f6-3a5cc645f8e2', '2026-10-20 01:15:56.095706+00');
INSERT INTO public.audit_logs VALUES ('8a515127-663f-4f31-b7c0-7086499c39fe', 'f2aa7748-e7cd-497e-8bab-dfb8d3429908', '232c2ae1-cde5-4339-a2dd-8208ccfddfd6', 'Admin Halora', 'LOGIN', 'account', 'f2aa7748-e7cd-497e-8bab-dfb8d3429908', '906b1325-f55f-4173-b02d-71618bc42700', '2026-10-20 07:58:39.089401+00');
INSERT INTO public.audit_logs VALUES ('ef68f344-01f2-4bb9-aa02-dc08001043ec', 'f2aa7748-e7cd-497e-8bab-dfb8d3429908', '232c2ae1-cde5-4339-a2dd-8208ccfddfd6', 'Admin Halora', 'CREATE', 'promotions', '8b0d1d01-27c4-432a-bd25-07db88e828ac', '3da18b3f-394f-4182-ba2f-0fae82714067', '2026-10-20 09:20:00.910239+00');
INSERT INTO public.audit_logs VALUES ('244c314f-4b5e-4ce5-968d-64e6bbf60765', 'f2aa7748-e7cd-497e-8bab-dfb8d3429908', '232c2ae1-cde5-4339-a2dd-8208ccfddfd6', 'Admin Halora', 'CREATE', 'vouchers', '0fe1a5f0-3867-45e4-a7f6-d93aeb2c9da5', '3da18b3f-394f-4182-ba2f-0fae82714067', '2026-10-20 09:20:00.910239+00');
INSERT INTO public.audit_logs VALUES ('4f083b2e-f272-41b1-8594-e4b3c2d0bb26', 'c6ff3bf8-9f56-4654-b94e-dcf48eb465af', NULL, 'Abc', 'LOGIN', 'account', 'c6ff3bf8-9f56-4654-b94e-dcf48eb465af', 'e162a89f-d806-46f4-a790-43ec1853b2d3', '2026-10-22 02:19:20.310152+00');


--
-- Data for Name: banners; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.banners VALUES ('d42b28cc-9c6f-4f13-96ee-7881999757b6', 'BN01', 'Sản phẩm mới', NULL, '0aae87ce-f578-486b-a28a-0a85d3aa32e7', NULL, 0, 'ACTIVE', '2026-10-20 00:50:19.419495+00', '2026-10-20 00:50:19.419495+00', 1);


--
-- Data for Name: brands; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.brands VALUES ('3b725870-36f8-4ffb-ba2a-e6991f330821', 'TH01', 'L''Oréal', ' Tập đoàn mỹ phẩm lớn nhất thế giới đến từ Pháp, được thành lập từ năm 1909 bởi nhà hóa học Eugène Schueller. Với khẩu hiệu nổi tiếng toàn cầu "Vì bạn xứng đáng" (Because you''re worth it).', 'ACTIVE', '2026-10-19 07:00:53.805986+00', '2026-10-19 07:00:53.805986+00', 1, '1129de99-1165-4945-87be-a0b0f8de7ccf');
INSERT INTO public.brands VALUES ('6ab7e847-7377-483d-be15-ecfd771a938c', 'TH02', 'Innisfree', 'Là một thương hiệu mỹ phẩm nổi tiếng của Hàn Quốc, được thành lập vào năm 2000 thuộc Tập đoàn AmorePacific. Thương hiệu này theo đuổi chủ nghĩa tự nhiên, nổi tiếng với các sản phẩm chăm sóc da sử dụng nguyên liệu hữu cơ lành tính từ đảo Jeju, đặc biệt là các dòng sản phẩm chiết xuất từ trà xanh, tro núi lửa và hoa anh đào.', 'ACTIVE', '2026-10-19 07:01:46.495872+00', '2026-10-19 07:01:46.495872+00', 1, '384d610d-7f40-46fa-83af-33d72552c2df');
INSERT INTO public.brands VALUES ('1ec49b60-29a2-4787-8688-a4971788610c', 'TH03', 'La Roche-Posay', 'Là một thương hiệu dược mỹ phẩm nổi tiếng của Pháp, được hơn 90.000 chuyên gia da liễu trên toàn thế giới khuyên dùng nhờ thành phần nước khoáng độc quyền và các công thức tối giản, an toàn cho cả làn da nhạy cảm nhất. Thương hiệu này chuyên cung cấp các giải pháp chăm sóc da toàn diện từ kem chống nắng, kem dưỡng phục hồi, đến các dòng sản phẩm đặc trị mụn và chống lão hóa.', 'ACTIVE', '2026-10-19 07:03:47.043828+00', '2026-10-19 07:03:47.043828+00', 1, 'c8dd8045-61e2-4bf4-a4b2-e4f6eaa8426b');
INSERT INTO public.brands VALUES ('23cbeade-d559-4e35-aab0-b47e80f4e6e8', 'TH04', '3CE', 'Thương hiệu mỹ phẩm đình đám đến từ Hàn Quốc, thuộc sở hữu của Stylenanda. Thương hiệu này đặc biệt nổi tiếng trong cộng đồng làm đẹp nhờ các dòng sản phẩm trang điểm có phong cách trẻ trung, hiện đại cùng bảng màu cực kỳ thời thượng và hợp xu hướng.', 'ACTIVE', '2026-10-19 07:05:14.725731+00', '2026-10-19 07:05:14.725731+00', 1, '487e8bb5-b2d9-48b0-ab02-844a45a38bbe');
INSERT INTO public.brands VALUES ('fa40bfd2-f008-40fb-8219-c9831b3aa4da', 'TH05', 'Black Rouge', 'Thương hiệu mỹ phẩm phân khúc bình dân nổi tiếng đến từ Hàn Quốc, đặc biệt được ưa chuộng rộng rãi tại Việt Nam nhờ các dòng son môi thời thượng, chất son mềm mịn và giá cả cực kỳ học sinh - sinh viên.', 'ACTIVE', '2026-10-19 07:06:15.588708+00', '2026-10-19 07:06:15.588708+00', 1, '60da3e85-d6da-487c-a16e-6a5e46efde48');
INSERT INTO public.brands VALUES ('298a6951-b9d3-4292-bded-e8fa377f599b', 'TH06', 'Cocoon', 'Thương hiệu mỹ phẩm 100% thuần chay đầu tiên tại Việt Nam (được thành lập từ năm 2013 bởi nhà đồng sáng lập Nguyễn Bảo Tín). Hãng nổi tiếng với triết lý kết hợp các nguồn nguyên liệu nông sản quen thuộc của Việt Nam (như bí đao, cà phê Đắk Lắk, nghệ Hưng Yên, bưởi, sen Hậu Giang) với các hoạt chất khoa học tiên tiến để chăm sóc da và tóc.', 'ACTIVE', '2026-10-19 07:08:05.528239+00', '2026-10-19 07:08:05.528239+00', 1, '16007e32-dc0e-4de3-a5aa-79c894baf180');


--
-- Data for Name: business_code_counters; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.business_code_counters VALUES ('HD', 0);
INSERT INTO public.business_code_counters VALUES ('DC', 0);
INSERT INTO public.business_code_counters VALUES ('KMSP', 0);
INSERT INTO public.business_code_counters VALUES ('LSP', 7);
INSERT INTO public.business_code_counters VALUES ('TH', 6);
INSERT INTO public.business_code_counters VALUES ('KH', 1);
INSERT INTO public.business_code_counters VALUES ('TK', 3);
INSERT INTO public.business_code_counters VALUES ('NV', 2);
INSERT INTO public.business_code_counters VALUES ('BN', 1);
INSERT INTO public.business_code_counters VALUES ('SP', 3);
INSERT INTO public.business_code_counters VALUES ('SKU', 3);
INSERT INTO public.business_code_counters VALUES ('NCC', 2);
INSERT INTO public.business_code_counters VALUES ('PN', 2);
INSERT INTO public.business_code_counters VALUES ('DH', 1);
INSERT INTO public.business_code_counters VALUES ('KMHD', 1);
INSERT INTO public.business_code_counters VALUES ('VC', 2);
INSERT INTO public.business_code_counters VALUES ('KM', 2);


--
-- Data for Name: cart_items; Type: TABLE DATA; Schema: public; Owner: -
--



--
-- Data for Name: carts; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.carts VALUES ('5d60e2b0-f786-4587-9719-9e0293c2e93f', '1d4d7cdc-6937-4ad3-8bc0-8576e78c5ace', '2026-10-19 07:34:11.969809+00', '2026-10-20 01:06:29.290895+00', 3);


--
-- Data for Name: categories; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.categories VALUES ('663fea84-0cb9-4dbc-8bdd-72bf01473073', 'LSP01', 'Chăm sóc da mặt', 'Bao gồm sửa rửa mặt, tẩy trang, toner, serum, kem dưỡng, kem chống nắng, mặt nạ.', 'ACTIVE', '2026-10-19 06:55:25.062639+00', '2026-10-19 06:55:25.062639+00', 1);
INSERT INTO public.categories VALUES ('fb998eb2-6025-4a0a-b328-70cee57e60ce', 'LSP02', 'Trang điểm', 'Gồm các sản phẩm make up làm đẹp: son môi, kem nền / cushion, phấn phủ, trang điểm mắt', 'ACTIVE', '2026-10-19 06:56:17.801652+00', '2026-10-19 06:56:17.801652+00', 1);
INSERT INTO public.categories VALUES ('0fa87ee7-4a20-4e18-84fb-005569410fda', 'LSP03', 'Chăm sóc cơ thể', 'Gồm các sản phẩm sữa tắm, dưỡng thể, tẩy tế bào chết.', 'ACTIVE', '2026-10-19 06:56:58.665208+00', '2026-10-19 06:56:58.665208+00', 1);
INSERT INTO public.categories VALUES ('e699d225-639a-4a5e-b9f9-08d6008350d6', 'LSP04', 'Chăm sóc tóc', 'Gồm dầu gội, dầu xả, ủ tóc / dưỡng tóc', 'ACTIVE', '2026-10-19 06:57:29.288404+00', '2026-10-19 06:57:29.288404+00', 1);
INSERT INTO public.categories VALUES ('2ce047f9-815b-4ed7-acc9-16a490886de2', 'LSP05', 'Nước hoa', 'Gồm có nước hoa dành cho nữ, nước hoa dành cho nam, nước hoa Unisex', 'ACTIVE', '2026-10-19 06:58:08.881326+00', '2026-10-19 06:58:08.881326+00', 1);
INSERT INTO public.categories VALUES ('70e5377b-1c09-40c4-8af4-98be87bc4f7b', 'LSP06', 'Dụng cụ & phụ kiện', 'Gồm các dụng cụ trang điểm', 'ACTIVE', '2026-10-19 06:58:38.820357+00', '2026-10-19 06:58:38.820357+00', 1);
INSERT INTO public.categories VALUES ('0e1bd420-b7d7-4026-90be-f471617d73bb', 'LSP07', 'Combo & bộ sản phẩm', 'Combo skincare, set trang điểm và bộ quà tặng', 'ACTIVE', '2026-10-19 06:59:08.022404+00', '2026-10-19 06:59:08.022404+00', 1);


--
-- Data for Name: customer_addresses; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.customer_addresses VALUES ('43a8a854-deec-4988-a404-5df5b90e81b1', '1d4d7cdc-6937-4ad3-8bc0-8576e78c5ace', 'abc', '0123456789', '123 thu', 'TPHCM', 'test', true, '2026-10-20 01:06:08.350366+00', '2026-10-20 01:06:08.350366+00', 1);


--
-- Data for Name: customers; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.customers VALUES ('1d4d7cdc-6937-4ad3-8bc0-8576e78c5ace', 'KH01', 'c6ff3bf8-9f56-4654-b94e-dcf48eb465af', 'CUSTOMER', 'Abc', '0246813579', 'ACTIVE', '2026-10-19 07:34:11.969809+00', '2026-10-19 07:34:11.969809+00', 1);


--
-- Data for Name: employee_roles; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.employee_roles VALUES ('232c2ae1-cde5-4339-a2dd-8208ccfddfd6', '5424a608-45e9-4068-958e-97f37ca60627');
INSERT INTO public.employee_roles VALUES ('090f60ed-19f5-4ff4-ae3f-6b39bf4af478', '273d0b4a-9825-4bc9-8a11-4773ad07757a');


--
-- Data for Name: employees; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.employees VALUES ('090f60ed-19f5-4ff4-ae3f-6b39bf4af478', 'NV02', '57ac37a3-4fdb-483a-b7e3-892d0b47664e', 'STAFF', 'Xyz', '0912345678', 'xyz@gmail.com', '', 'ACTIVE', '2026-10-19 08:21:20.231583+00', '2026-10-19 08:21:20.231583+00', 1);
INSERT INTO public.employees VALUES ('232c2ae1-cde5-4339-a2dd-8208ccfddfd6', 'NV01', 'f2aa7748-e7cd-497e-8bab-dfb8d3429908', 'STAFF', 'Admin Halora', '0187598225', 'admin-6531d2e7@halora.test', 'Quản trị hệ thống', 'ACTIVE', '2026-10-18 09:30:32.596207+00', '2026-10-19 08:21:49.79721+00', 2);


--
-- Data for Name: goods_receipt_items; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.goods_receipt_items VALUES ('e98df537-132c-4d83-ac34-4cabbb4245e7', 'b1d4cd87-21af-47bb-9a1b-0b3acb75b3eb', '919397c2-4150-4e0c-a6da-b32a0fd782d6', '91976092-3d19-4fdc-aad0-26b29123f363', '8c7318fb-5a7e-4981-bf1e-0bbb48d8a68c', 'Son kem lì nhung mịn 3CE Velvet Lip Tint', 'Daffodil', 'SKU01', 20, 150000, 3000000);
INSERT INTO public.goods_receipt_items VALUES ('49f88153-fef0-4720-8f5d-6683c278eda4', '3f471bb6-ff7f-4f42-80f9-4f90e16ce3f6', '3460159d-7df7-4bd6-b34e-f2e46e387286', 'e61c4d5c-7a44-4d9c-9563-2a40572f9bbb', '3f96b64e-924e-4b02-8766-e9a2175b2911', 'Sữa rửa mặt trà xanh sạch sâu ẩm mịn INNISFREE Green Tea Amino Cleansing Foam 150g', 'Sữa rửa mặt trà xanh sạch sâu ẩm mịn INNISFREE Green Tea Amino Cleansing Foam 150g', 'SKU03', 50, 160000, 8000000);


--
-- Data for Name: goods_receipts; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.goods_receipts VALUES ('b1d4cd87-21af-47bb-9a1b-0b3acb75b3eb', 'PN01', '919397c2-4150-4e0c-a6da-b32a0fd782d6', 'Công ty TNHH A', '232c2ae1-cde5-4339-a2dd-8208ccfddfd6', 'Admin Halora', '2026-10-20 09:29:28+00', '2026-10-19 09:38:45.070343+00', 'POSTED', NULL, 3000000, '2026-10-19 09:30:12.216036+00', '2026-10-19 09:38:45.072404+00', 2);
INSERT INTO public.goods_receipts VALUES ('3f471bb6-ff7f-4f42-80f9-4f90e16ce3f6', 'PN02', '3460159d-7df7-4bd6-b34e-f2e46e387286', 'Công ty TNHH B', '232c2ae1-cde5-4339-a2dd-8208ccfddfd6', 'Admin Halora', '2026-10-20 01:01:12.103+00', '2026-10-20 01:01:51.865188+00', 'POSTED', NULL, 8000000, '2026-10-20 01:01:34.006662+00', '2026-10-20 01:01:51.865303+00', 2);


--
-- Data for Name: inventory_adjustment_items; Type: TABLE DATA; Schema: public; Owner: -
--



--
-- Data for Name: inventory_adjustments; Type: TABLE DATA; Schema: public; Owner: -
--



--
-- Data for Name: inventory_balances; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.inventory_balances VALUES ('928bb1b4-725f-4239-8f05-16a83031deb2', 0, '2026-10-19 08:44:21.460106+00');
INSERT INTO public.inventory_balances VALUES ('8c7318fb-5a7e-4981-bf1e-0bbb48d8a68c', 20, '2026-10-19 09:38:45.053538+00');
INSERT INTO public.inventory_balances VALUES ('3f96b64e-924e-4b02-8766-e9a2175b2911', 50, '2026-10-20 01:01:51.860931+00');


--
-- Data for Name: invoice_items; Type: TABLE DATA; Schema: public; Owner: -
--



--
-- Data for Name: invoices; Type: TABLE DATA; Schema: public; Owner: -
--



--
-- Data for Name: media_assets; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.media_assets VALUES ('1129de99-1165-4945-87be-a0b0f8de7ccf', 'http://localhost:8081/media/1129de99-1165-4945-87be-a0b0f8de7ccf.png', '1129de99-1165-4945-87be-a0b0f8de7ccf.png', 'image/png', 4452, 'images.png', 'f2aa7748-e7cd-497e-8bab-dfb8d3429908', '2026-10-19 07:00:01.025465+00');
INSERT INTO public.media_assets VALUES ('384d610d-7f40-46fa-83af-33d72552c2df', 'http://localhost:8081/media/384d610d-7f40-46fa-83af-33d72552c2df.png', '384d610d-7f40-46fa-83af-33d72552c2df.png', 'image/png', 6262, 'images (1).png', 'f2aa7748-e7cd-497e-8bab-dfb8d3429908', '2026-10-19 07:01:21.03458+00');
INSERT INTO public.media_assets VALUES ('c8dd8045-61e2-4bf4-a4b2-e4f6eaa8426b', 'http://localhost:8081/media/c8dd8045-61e2-4bf4-a4b2-e4f6eaa8426b.jpg', 'c8dd8045-61e2-4bf4-a4b2-e4f6eaa8426b.jpg', 'image/jpeg', 24533, 'images.jpg', 'f2aa7748-e7cd-497e-8bab-dfb8d3429908', '2026-10-19 07:03:17.67932+00');
INSERT INTO public.media_assets VALUES ('487e8bb5-b2d9-48b0-ab02-844a45a38bbe', 'http://localhost:8081/media/487e8bb5-b2d9-48b0-ab02-844a45a38bbe.jpg', '487e8bb5-b2d9-48b0-ab02-844a45a38bbe.jpg', 'image/jpeg', 17851, 'images (1).jpg', 'f2aa7748-e7cd-497e-8bab-dfb8d3429908', '2026-10-19 07:04:49.215631+00');
INSERT INTO public.media_assets VALUES ('60da3e85-d6da-487c-a16e-6a5e46efde48', 'http://localhost:8081/media/60da3e85-d6da-487c-a16e-6a5e46efde48.jpg', '60da3e85-d6da-487c-a16e-6a5e46efde48.jpg', 'image/jpeg', 8932, 'images (2).jpg', 'f2aa7748-e7cd-497e-8bab-dfb8d3429908', '2026-10-19 07:06:14.026983+00');
INSERT INTO public.media_assets VALUES ('16007e32-dc0e-4de3-a5aa-79c894baf180', 'http://localhost:8081/media/16007e32-dc0e-4de3-a5aa-79c894baf180.jpg', '16007e32-dc0e-4de3-a5aa-79c894baf180.jpg', 'image/jpeg', 25541, 'images (3).jpg', 'f2aa7748-e7cd-497e-8bab-dfb8d3429908', '2026-10-19 07:07:38.845825+00');
INSERT INTO public.media_assets VALUES ('86eac8bd-b171-429a-be59-7bb91a4eb5cd', 'http://localhost:8081/media/86eac8bd-b171-429a-be59-7bb91a4eb5cd.jpg', '86eac8bd-b171-429a-be59-7bb91a4eb5cd.jpg', 'image/jpeg', 23202, 'images (4).jpg', 'f2aa7748-e7cd-497e-8bab-dfb8d3429908', '2026-10-19 07:08:52.264972+00');
INSERT INTO public.media_assets VALUES ('46fb2567-7e92-46ec-a2ac-75c510f035cd', 'http://localhost:8081/media/46fb2567-7e92-46ec-a2ac-75c510f035cd.jpg', '46fb2567-7e92-46ec-a2ac-75c510f035cd.jpg', 'image/jpeg', 80355, 'Son-3ce-Velvet-Lip-Tint-Definition.jpeg', 'f2aa7748-e7cd-497e-8bab-dfb8d3429908', '2026-10-19 07:17:30.247367+00');
INSERT INTO public.media_assets VALUES ('0aae87ce-f578-486b-a28a-0a85d3aa32e7', 'http://localhost:8081/media/0aae87ce-f578-486b-a28a-0a85d3aa32e7.jpg', '0aae87ce-f578-486b-a28a-0a85d3aa32e7.jpg', 'image/jpeg', 41793, 'mau-thiet-ke-poster-my-pham-dep-01.jpg', 'f2aa7748-e7cd-497e-8bab-dfb8d3429908', '2026-10-20 00:50:00.85241+00');
INSERT INTO public.media_assets VALUES ('05f85457-aca7-4031-a347-d6043b667326', 'http://localhost:8081/media/05f85457-aca7-4031-a347-d6043b667326.webp', '05f85457-aca7-4031-a347-d6043b667326.webp', 'image/webp', 13578, '20.webp', 'f2aa7748-e7cd-497e-8bab-dfb8d3429908', '2026-10-20 00:57:36.847816+00');


--
-- Data for Name: order_discounts; Type: TABLE DATA; Schema: public; Owner: -
--



--
-- Data for Name: order_items; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.order_items VALUES ('c5f46758-b6ec-4d72-b31d-41c48fd4bed2', '074912d5-4f9a-449b-9089-6c88cde16f0d', 'e61c4d5c-7a44-4d9c-9563-2a40572f9bbb', '3f96b64e-924e-4b02-8766-e9a2175b2911', 'Sữa rửa mặt trà xanh sạch sâu ẩm mịn INNISFREE Green Tea Amino Cleansing Foam 150g', 'Sữa rửa mặt trà xanh sạch sâu ẩm mịn INNISFREE Green Tea Amino Cleansing Foam 150g', 'SKU03', 'http://localhost:8081/media/05f85457-aca7-4031-a347-d6043b667326.webp', 50, 224000, 11200000, 0, 11200000, NULL);


--
-- Data for Name: order_promotion_rules; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.order_promotion_rules VALUES ('d4dfdd5a-d350-4680-a646-4f9baaace95e', 'beb88f35-d77a-4a00-92e1-7e5b88e1a3fc', 200000, 20.00, NULL, '2026-10-20 01:15:56.05794+00', '2026-10-20 01:15:56.05794+00', 1, 'KMHD01', DEFAULT, 'PERCENT', NULL);


--
-- Data for Name: order_status_history; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.order_status_history VALUES ('5d083954-6ed5-4a5b-b366-01c5ad1cbd51', '074912d5-4f9a-449b-9089-6c88cde16f0d', NULL, 'PENDING_CONFIRMATION', NULL, 'c6ff3bf8-9f56-4654-b94e-dcf48eb465af', 'Abc', '2026-10-20 01:06:29.264433+00');
INSERT INTO public.order_status_history VALUES ('9ef76812-aef9-46b2-b9a4-4e59034cb58e', '074912d5-4f9a-449b-9089-6c88cde16f0d', 'PENDING_CONFIRMATION', 'CANCELLED', 'Khách hàng yêu cầu hủy đơn qua website', 'c6ff3bf8-9f56-4654-b94e-dcf48eb465af', 'Abc', '2026-10-20 01:06:38.72892+00');


--
-- Data for Name: orders; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.orders VALUES ('074912d5-4f9a-449b-9089-6c88cde16f0d', 'DH01', '1d4d7cdc-6937-4ad3-8bc0-8576e78c5ace', 'Abc', 'CANCELLED', 'COD', 'abc', '0123456789', '123 thu', 'TPHCM', 'test', NULL, 11200000, 0, 0, 0, 30000, 11230000, NULL, NULL, NULL, '2026-10-20 01:06:38.734291+00', 'Khách hàng yêu cầu hủy đơn qua website', '2026-10-20 01:06:29.264433+00', '2026-10-20 01:06:38.735347+00', 3);


--
-- Data for Name: payments; Type: TABLE DATA; Schema: public; Owner: -
--



--
-- Data for Name: permissions; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.permissions VALUES ('f19576cb-9201-4be2-8869-e8cb4f037616', 'categories.read', 'categories.read', 'Quyền hệ thống Halora: categories.read');
INSERT INTO public.permissions VALUES ('596245f3-fcd5-4f4a-adee-4e418d4cbc8f', 'categories.create', 'categories.create', 'Quyền hệ thống Halora: categories.create');
INSERT INTO public.permissions VALUES ('9fe2e482-2770-4e3a-958d-9b5e9b1c957e', 'categories.update', 'categories.update', 'Quyền hệ thống Halora: categories.update');
INSERT INTO public.permissions VALUES ('c40c5e23-f66a-443e-94b6-65ef5de5885e', 'categories.delete', 'categories.delete', 'Quyền hệ thống Halora: categories.delete');
INSERT INTO public.permissions VALUES ('d9366acb-5cb7-4077-8267-3f257e3ea444', 'brands.read', 'brands.read', 'Quyền hệ thống Halora: brands.read');
INSERT INTO public.permissions VALUES ('8060035e-613e-468c-a7ee-ad644e91a065', 'brands.create', 'brands.create', 'Quyền hệ thống Halora: brands.create');
INSERT INTO public.permissions VALUES ('6f7757f2-347c-43ae-a433-de7d07b57170', 'brands.update', 'brands.update', 'Quyền hệ thống Halora: brands.update');
INSERT INTO public.permissions VALUES ('cfaca77b-6101-45f0-9723-b936e14f263f', 'brands.delete', 'brands.delete', 'Quyền hệ thống Halora: brands.delete');
INSERT INTO public.permissions VALUES ('181d79e8-871c-40c4-8cbc-7d2700472ae3', 'products.read', 'products.read', 'Quyền hệ thống Halora: products.read');
INSERT INTO public.permissions VALUES ('59a82b80-798b-4a21-be5a-48c1c5e2c21f', 'products.create', 'products.create', 'Quyền hệ thống Halora: products.create');
INSERT INTO public.permissions VALUES ('26d15041-b5a6-44c7-9014-b6598e184167', 'products.update', 'products.update', 'Quyền hệ thống Halora: products.update');
INSERT INTO public.permissions VALUES ('250f680b-130e-4ae4-a3fa-13ea89ae388e', 'products.delete', 'products.delete', 'Quyền hệ thống Halora: products.delete');
INSERT INTO public.permissions VALUES ('9c3f9f07-d870-46a3-8a18-f15fa05ea29a', 'customers.read', 'customers.read', 'Quyền hệ thống Halora: customers.read');
INSERT INTO public.permissions VALUES ('86739854-5304-40b8-a81a-a9b0430ec042', 'customers.update', 'customers.update', 'Quyền hệ thống Halora: customers.update');
INSERT INTO public.permissions VALUES ('20e05583-4bab-4a53-bcb8-bd00104dfda5', 'customers.delete', 'customers.delete', 'Quyền hệ thống Halora: customers.delete');
INSERT INTO public.permissions VALUES ('0b0b679e-5e22-4faf-8ea1-1d24b24f722b', 'employees.read', 'employees.read', 'Quyền hệ thống Halora: employees.read');
INSERT INTO public.permissions VALUES ('61e6b321-11b4-4d55-8715-fa7f4047fe69', 'employees.create', 'employees.create', 'Quyền hệ thống Halora: employees.create');
INSERT INTO public.permissions VALUES ('41f2cc86-4705-446d-b2e3-34833ab1e713', 'employees.update', 'employees.update', 'Quyền hệ thống Halora: employees.update');
INSERT INTO public.permissions VALUES ('ea13a510-d812-4f81-9f57-ca3025bfd590', 'employees.delete', 'employees.delete', 'Quyền hệ thống Halora: employees.delete');
INSERT INTO public.permissions VALUES ('e2fa3362-d313-42a4-ab6e-b1b86a2c0cd4', 'employees.createAccount', 'employees.createAccount', 'Quyền hệ thống Halora: employees.createAccount');
INSERT INTO public.permissions VALUES ('feb1fb13-49a4-4f51-be9e-382acb6ffb3b', 'employees.assignRoles', 'employees.assignRoles', 'Quyền hệ thống Halora: employees.assignRoles');
INSERT INTO public.permissions VALUES ('ff3a3773-0f18-4e8e-a58f-dc9f216604a4', 'accounts.read', 'accounts.read', 'Quyền hệ thống Halora: accounts.read');
INSERT INTO public.permissions VALUES ('a88f75f3-6a63-42cc-bfca-2a83b02a17ab', 'accounts.update', 'accounts.update', 'Quyền hệ thống Halora: accounts.update');
INSERT INTO public.permissions VALUES ('53b636c6-dba0-4a22-8115-28d6b7a5f78e', 'roles.read', 'roles.read', 'Quyền hệ thống Halora: roles.read');
INSERT INTO public.permissions VALUES ('4b09f0a1-ae9f-4507-b7d7-79fc37bb6e20', 'permissions.read', 'permissions.read', 'Quyền hệ thống Halora: permissions.read');
INSERT INTO public.permissions VALUES ('c975885b-c63a-4a46-937b-d91d203bd1df', 'suppliers.read', 'suppliers.read', 'Quyền hệ thống Halora: suppliers.read');
INSERT INTO public.permissions VALUES ('9156eddf-8323-4e52-9a72-9ec49f3cec68', 'suppliers.create', 'suppliers.create', 'Quyền hệ thống Halora: suppliers.create');
INSERT INTO public.permissions VALUES ('c20f24c7-4e44-4d50-814d-f731ccfeae7e', 'suppliers.update', 'suppliers.update', 'Quyền hệ thống Halora: suppliers.update');
INSERT INTO public.permissions VALUES ('fee95416-9f9f-443f-81da-0393b62067c7', 'suppliers.delete', 'suppliers.delete', 'Quyền hệ thống Halora: suppliers.delete');
INSERT INTO public.permissions VALUES ('f89f675e-2aef-4cee-8301-398ec38a4a1e', 'promotions.read', 'promotions.read', 'Quyền hệ thống Halora: promotions.read');
INSERT INTO public.permissions VALUES ('21618d00-dab9-450c-bd15-d8d2bb3a927f', 'promotions.create', 'promotions.create', 'Quyền hệ thống Halora: promotions.create');
INSERT INTO public.permissions VALUES ('0b96ce1b-7cc3-4cdd-9922-3ca77624ef47', 'promotions.update', 'promotions.update', 'Quyền hệ thống Halora: promotions.update');
INSERT INTO public.permissions VALUES ('822a4bb5-b562-4184-927f-99dbb13a615a', 'promotions.delete', 'promotions.delete', 'Quyền hệ thống Halora: promotions.delete');
INSERT INTO public.permissions VALUES ('c3c4cd43-552b-49cd-ac35-87b9ccfcd6db', 'orders.read', 'orders.read', 'Quyền hệ thống Halora: orders.read');
INSERT INTO public.permissions VALUES ('722d3bca-4864-4887-9877-a89b2e2cc97a', 'orders.confirm', 'orders.confirm', 'Quyền hệ thống Halora: orders.confirm');
INSERT INTO public.permissions VALUES ('9f4678b2-9ed4-420a-87f7-82a93a885fd2', 'orders.dispatch', 'orders.dispatch', 'Quyền hệ thống Halora: orders.dispatch');
INSERT INTO public.permissions VALUES ('78185802-fcf3-4bd4-9f8b-8df589b0c47f', 'orders.complete', 'orders.complete', 'Quyền hệ thống Halora: orders.complete');
INSERT INTO public.permissions VALUES ('0c6f187b-2242-42ea-8754-a86fc02d85a5', 'orders.cancel', 'orders.cancel', 'Quyền hệ thống Halora: orders.cancel');
INSERT INTO public.permissions VALUES ('53538069-6d8d-49dd-a0cb-3c46e7a115b4', 'payments.create', 'payments.create', 'Quyền hệ thống Halora: payments.create');
INSERT INTO public.permissions VALUES ('e0a1f296-7b0c-440c-b092-6468fb29d003', 'payments.confirm', 'payments.confirm', 'Quyền hệ thống Halora: payments.confirm');
INSERT INTO public.permissions VALUES ('e52194fe-1cbe-4b3d-8b71-555d908e6622', 'payments.fail', 'payments.fail', 'Quyền hệ thống Halora: payments.fail');
INSERT INTO public.permissions VALUES ('1e7e3743-2e97-4a47-bc7d-3cdc416e8bcc', 'refunds.confirm', 'refunds.confirm', 'Quyền hệ thống Halora: refunds.confirm');
INSERT INTO public.permissions VALUES ('89c97f76-991b-47f0-8f7d-30f1a52a384d', 'refunds.fail', 'refunds.fail', 'Quyền hệ thống Halora: refunds.fail');
INSERT INTO public.permissions VALUES ('49a7ce31-7d1b-4174-ae78-548269476994', 'invoices.read', 'invoices.read', 'Quyền hệ thống Halora: invoices.read');
INSERT INTO public.permissions VALUES ('5a8fce0f-b607-4146-aeb5-21fff8a9d34a', 'invoices.create', 'invoices.create', 'Quyền hệ thống Halora: invoices.create');
INSERT INTO public.permissions VALUES ('1f6a49d8-f080-4b88-987c-4a5c628f2bd9', 'invoices.update', 'invoices.update', 'Quyền hệ thống Halora: invoices.update');
INSERT INTO public.permissions VALUES ('72249a7c-f32a-41df-8cb8-0250fe5d1096', 'invoices.delete', 'invoices.delete', 'Quyền hệ thống Halora: invoices.delete');
INSERT INTO public.permissions VALUES ('3efbc212-49cf-4ee2-8117-00adc4edc61b', 'invoices.post', 'invoices.post', 'Quyền hệ thống Halora: invoices.post');
INSERT INTO public.permissions VALUES ('dc17dc2c-34b5-4b96-955c-76e95728a427', 'invoices.export', 'invoices.export', 'Quyền hệ thống Halora: invoices.export');
INSERT INTO public.permissions VALUES ('5159fb9d-b233-4db0-9c82-be784a87f1ec', 'goodsReceipts.read', 'goodsReceipts.read', 'Quyền hệ thống Halora: goodsReceipts.read');
INSERT INTO public.permissions VALUES ('2bb8aac3-357d-4a9c-83ef-e1fab0be625e', 'goodsReceipts.create', 'goodsReceipts.create', 'Quyền hệ thống Halora: goodsReceipts.create');
INSERT INTO public.permissions VALUES ('d62c19c1-fbb2-42e0-b413-61f7b474d4d1', 'goodsReceipts.update', 'goodsReceipts.update', 'Quyền hệ thống Halora: goodsReceipts.update');
INSERT INTO public.permissions VALUES ('095e4cb9-9ae9-4946-b8fd-17f4ed519482', 'goodsReceipts.delete', 'goodsReceipts.delete', 'Quyền hệ thống Halora: goodsReceipts.delete');
INSERT INTO public.permissions VALUES ('b12f6a6d-9a5c-4cf5-968d-280ae07b1f5b', 'goodsReceipts.post', 'goodsReceipts.post', 'Quyền hệ thống Halora: goodsReceipts.post');
INSERT INTO public.permissions VALUES ('9486cffd-4640-4ee4-be7b-8f63a440f407', 'goodsReceipts.export', 'goodsReceipts.export', 'Quyền hệ thống Halora: goodsReceipts.export');
INSERT INTO public.permissions VALUES ('4de7920b-94aa-4273-a9b6-a6559ebd6ed1', 'inventory.read', 'inventory.read', 'Quyền hệ thống Halora: inventory.read');
INSERT INTO public.permissions VALUES ('5f1f8695-98e1-4f33-b082-6b8bcfa1c042', 'inventoryAdjustments.read', 'inventoryAdjustments.read', 'Quyền hệ thống Halora: inventoryAdjustments.read');
INSERT INTO public.permissions VALUES ('e60b0707-ac2f-4a7f-93af-87c92bed85b9', 'inventoryAdjustments.create', 'inventoryAdjustments.create', 'Quyền hệ thống Halora: inventoryAdjustments.create');
INSERT INTO public.permissions VALUES ('4bba4819-9fc8-4795-a3b7-aaeb99969678', 'inventoryAdjustments.update', 'inventoryAdjustments.update', 'Quyền hệ thống Halora: inventoryAdjustments.update');
INSERT INTO public.permissions VALUES ('2997f3e2-e1b4-4b9c-89f1-92d01770bd5a', 'inventoryAdjustments.delete', 'inventoryAdjustments.delete', 'Quyền hệ thống Halora: inventoryAdjustments.delete');
INSERT INTO public.permissions VALUES ('3396c551-decb-4123-ad44-704006e47886', 'inventoryAdjustments.post', 'inventoryAdjustments.post', 'Quyền hệ thống Halora: inventoryAdjustments.post');
INSERT INTO public.permissions VALUES ('a51654c7-9881-41f2-ab8e-84278fe4fd0c', 'reports.read', 'reports.read', 'Quyền hệ thống Halora: reports.read');
INSERT INTO public.permissions VALUES ('adebd887-9f9e-4470-b4ee-6c5253664a0c', 'reports.export', 'reports.export', 'Quyền hệ thống Halora: reports.export');
INSERT INTO public.permissions VALUES ('660f3edb-8a29-42fa-8854-c55e1c99d9e5', 'media.create', 'media.create', 'Quyền hệ thống Halora: media.create');
INSERT INTO public.permissions VALUES ('045b2b7e-1c6b-4150-be49-641202bfbb51', 'banners.read', 'banners.read', 'Quyền hệ thống Halora: banners.read');
INSERT INTO public.permissions VALUES ('7952570b-67dd-4422-915c-d41c6dad1a49', 'banners.create', 'banners.create', 'Quyền hệ thống Halora: banners.create');
INSERT INTO public.permissions VALUES ('8cdf3511-e0ac-4a4c-ba58-02a5e34f38bb', 'banners.update', 'banners.update', 'Quyền hệ thống Halora: banners.update');
INSERT INTO public.permissions VALUES ('90b2890b-1fab-4df7-867a-613aed9e6956', 'banners.delete', 'banners.delete', 'Quyền hệ thống Halora: banners.delete');


--
-- Data for Name: product_images; Type: TABLE DATA; Schema: public; Owner: -
--



--
-- Data for Name: product_promotion_rules; Type: TABLE DATA; Schema: public; Owner: -
--



--
-- Data for Name: product_variants; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.product_variants VALUES ('8c7318fb-5a7e-4981-bf1e-0bbb48d8a68c', '91976092-3d19-4fdc-aad0-26b29123f363', 'SKU01', 'Daffodil', 'Đậu đỏ', NULL, NULL, 287100, NULL, 10, 'ACTIVE', '2026-10-19 07:32:20.702106+00', '2026-10-19 07:32:20.702106+00', 1);
INSERT INTO public.product_variants VALUES ('928bb1b4-725f-4239-8f05-16a83031deb2', '02e1f91a-6fa3-4200-9bcc-f7aa54c7c217', 'SKU02', 'Son dưỡng môi Cocoon dầu dừa Bến Tre', NULL, NULL, NULL, 32000, NULL, 10, 'ACTIVE', '2026-10-19 08:44:21.460106+00', '2026-10-19 08:44:21.460106+00', 1);
INSERT INTO public.product_variants VALUES ('3f96b64e-924e-4b02-8766-e9a2175b2911', 'e61c4d5c-7a44-4d9c-9563-2a40572f9bbb', 'SKU03', 'Sữa rửa mặt trà xanh sạch sâu ẩm mịn INNISFREE Green Tea Amino Cleansing Foam 150g', NULL, NULL, NULL, 224000, NULL, 10, 'ACTIVE', '2026-10-20 00:58:30.654316+00', '2026-10-20 00:58:30.654316+00', 1);


--
-- Data for Name: products; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.products VALUES ('02e1f91a-6fa3-4200-9bcc-f7aa54c7c217', 'SP01', 'Son dưỡng môi Cocoon dầu dừa Bến Tre', 'son-duong-moi-cocoon-dau-dua-ben-tre', 'fb998eb2-6025-4a0a-b328-70cee57e60ce', '298a6951-b9d3-4292-bded-e8fa377f599b', 'Son dưỡng dầu dừa Bến Tre 5g đến từ thương hiệu mỹ phẩm Cocoon của Việt Nam. Đây là sản phẩm thuần chay tự nhiên 100% từ thành phần thực vật, không chứa các chất có hại cho môi. Son dưỡng dầu dừa Bến Tre giúp đôi môi mềm mượt, căng mọng, chống khô môi, nứt nẻ do thời tiết.', 'Cocos nucifera Oil, Bis-Diglyceryl Polyacyladipate-2, Synthetic Beeswax, Candelilla Cera, C15-19, Alkane, Butyrospermum Parkii Butter, Tocopheryl acetate, C10-18 Triglycerides', 'Son dưỡng có mùi thơm tự nhiên từ dầu dừa Bến Tre giúp dưỡng ẩm, bảo vệ và chống khô môi do thời tiết.', false, 'ACTIVE', '2026-10-19 07:11:13.753205+00', '2026-10-19 07:11:13.753205+00', 1, '86eac8bd-b171-429a-be59-7bb91a4eb5cd');
INSERT INTO public.products VALUES ('91976092-3d19-4fdc-aad0-26b29123f363', 'SP02', 'Son kem lì nhung mịn 3CE Velvet Lip Tint', 'son-kem-li-nhung-min-3ce-velvet-lip-tint', 'fb998eb2-6025-4a0a-b328-70cee57e60ce', '23cbeade-d559-4e35-aab0-b47e80f4e6e8', 'Thỏi son nhung lì 3CE huyền thoại với tham vọng sẽ chinh phục phái đẹp bằng BST son đã được "tích hợp 2 trong 1" - Chất son nhung mịn vừa đóng vai trò như là một lớp lót lấp đầy đôi môi của bạn, vừa tan chảy vào môi, tạo cảm giác mịn mướt. Chất son nhung mịn lì lên chuẩn và làm nổi bật được các màu son trên gương mặt, mang đến cho các cô gái một vẻ ngoài rực rỡ và quyến rũ.', 'DIMETHICONE, ROSE EXTRACT, CYCLOPENTASILOXANE, POLYGLYCERYL-2 TRIISOSTEARATE, DIMETHICONE CROSSPOLYMER, DIMETHICONE/VINYL DIMETHICONE CROSSPOLYMER, ISODODECANE, CYCLOHEXASILOXANE, YELLOW 6 LAKE (CI 1', 'Làm đẹp cho môi', false, 'ACTIVE', '2026-10-19 07:16:31.166612+00', '2026-10-19 07:17:31.172057+00', 2, '46fb2567-7e92-46ec-a2ac-75c510f035cd');
INSERT INTO public.products VALUES ('e61c4d5c-7a44-4d9c-9563-2a40572f9bbb', 'SP03', 'Sữa rửa mặt trà xanh sạch sâu ẩm mịn INNISFREE Green Tea Amino Cleansing Foam 150g', 'sua-rua-mat-tra-xanh-sach-sau-am-min-innisfree-green-tea-amino-cleansing-foam-150g', '663fea84-0cb9-4dbc-8bdd-72bf01473073', '6ab7e847-7377-483d-be15-ecfd771a938c', 'Sữa rửa mặt Innisfree Green Tea (đặc biệt là dòng Green Tea Amino Cleansing Foam) nổi bật với khả năng làm sạch sâu bụi bẩn, dầu thừa mà vẫn cấp ẩm, cân bằng độ pH. Nhờ chiết xuất trà xanh tươi và phức hợp amino acid, sản phẩm giúp làm dịu da, ngăn ngừa mụn, mang lại làn da mềm mịn mà không gây khô căng sau khi rửa.', 'WATER / AQUA / EAU, GLYCERIN, MYRISTIC ACID, LAURIC ACID, POTASSIUM HYDROXIDE, STEARIC ACID, GLYCERYL STEARATE, GLYCOL DISTEARATE, PALMITIC ACID, LAURYL HYDROXYSULTAINE, POLYQUATERNIUM-22, LAURYL GLUCOSIDE, PROPANEDIOL, POTASSIUM COCOYL GLYCINATE, FRAGRANCE / PARFUM, 1,2-HEXANEDIOL, HYDROLYZED CORN STARCH, PINUS DENSIFLORA LEAF EXTRACT, LINALOOL, LIMONENE, DISODIUM EDTA, BUTYLENE GLYCOL, ARGININE*, ASPARTIC ACID*, GLUTAMIC ACID*, ETHYLHEXYLGLYCERIN, CAMELLIA SINENSIS LEAF EXTRACT, ACRYLATES/STEARYL METHACRYLATE COPOLYMER, TREMELLA FUCIFORMIS SPOROCARP EXTRACT, TETRASODIUM EDTA, HYALURONIC ACID, XANTHAN GUM, CERAMIDE NP, ACORUS CALAMUS ROOT EXTRACT', 'Làm sạch sâu, thông thoáng lỗ chân lông: Cuốn trôi bụi bẩn, bã nhờn và cặn trang điểm nhẹ, giúp da thông thoáng.
Dưỡng ẩm, hạn chế khô căng: Cung cấp độ ẩm dồi dào, cân bằng lượng dầu trên da để da luôn mềm mại sau khi sử dụng.
Làm dịu da : Chiết xuất trà xanh giàu chất chống oxy hóa, hỗ trợ làm dịu các vùng da bị kích ứng', true, 'ACTIVE', '2026-10-20 00:58:30.654316+00', '2026-10-20 01:04:24.946621+00', 3, '05f85457-aca7-4031-a347-d6043b667326');


--
-- Data for Name: promotion_usage; Type: TABLE DATA; Schema: public; Owner: -
--



--
-- Data for Name: promotions; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.promotions VALUES ('beb88f35-d77a-4a00-92e1-7e5b88e1a3fc', 'KM01', 'Giảm 20% cho đơn hàng từ 200k', NULL, '2026-10-20 01:14:16.665+00', '2026-10-27 01:14:16.665+00', 'ACTIVE', '2026-10-20 01:15:56.007997+00', '2026-10-20 01:15:56.105896+00', 2, 'ORDER', NULL);
INSERT INTO public.promotions VALUES ('8b0d1d01-27c4-432a-bd25-07db88e828ac', 'KM02', 'Giảm 25% cho đơn từ 100.000đ tối đa 50.000đ', NULL, '2026-10-20 09:18:59.884+00', '2026-10-27 09:18:59.884+00', 'DRAFT', '2026-10-20 09:20:00.910239+00', '2026-10-20 09:20:00.910239+00', 1, 'VOUCHER', NULL);


--
-- Data for Name: refunds; Type: TABLE DATA; Schema: public; Owner: -
--



--
-- Data for Name: role_permissions; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', '045b2b7e-1c6b-4150-be49-641202bfbb51');
INSERT INTO public.role_permissions VALUES ('273d0b4a-9825-4bc9-8a11-4773ad07757a', '045b2b7e-1c6b-4150-be49-641202bfbb51');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', '7952570b-67dd-4422-915c-d41c6dad1a49');
INSERT INTO public.role_permissions VALUES ('273d0b4a-9825-4bc9-8a11-4773ad07757a', '7952570b-67dd-4422-915c-d41c6dad1a49');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', '8cdf3511-e0ac-4a4c-ba58-02a5e34f38bb');
INSERT INTO public.role_permissions VALUES ('273d0b4a-9825-4bc9-8a11-4773ad07757a', '8cdf3511-e0ac-4a4c-ba58-02a5e34f38bb');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', '90b2890b-1fab-4df7-867a-613aed9e6956');
INSERT INTO public.role_permissions VALUES ('273d0b4a-9825-4bc9-8a11-4773ad07757a', '90b2890b-1fab-4df7-867a-613aed9e6956');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', 'f19576cb-9201-4be2-8869-e8cb4f037616');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', '596245f3-fcd5-4f4a-adee-4e418d4cbc8f');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', '9fe2e482-2770-4e3a-958d-9b5e9b1c957e');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', 'c40c5e23-f66a-443e-94b6-65ef5de5885e');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', 'd9366acb-5cb7-4077-8267-3f257e3ea444');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', '8060035e-613e-468c-a7ee-ad644e91a065');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', '6f7757f2-347c-43ae-a433-de7d07b57170');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', 'cfaca77b-6101-45f0-9723-b936e14f263f');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', '181d79e8-871c-40c4-8cbc-7d2700472ae3');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', '59a82b80-798b-4a21-be5a-48c1c5e2c21f');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', '26d15041-b5a6-44c7-9014-b6598e184167');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', '250f680b-130e-4ae4-a3fa-13ea89ae388e');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', '9c3f9f07-d870-46a3-8a18-f15fa05ea29a');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', '86739854-5304-40b8-a81a-a9b0430ec042');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', '20e05583-4bab-4a53-bcb8-bd00104dfda5');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', '0b0b679e-5e22-4faf-8ea1-1d24b24f722b');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', '61e6b321-11b4-4d55-8715-fa7f4047fe69');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', '41f2cc86-4705-446d-b2e3-34833ab1e713');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', 'ea13a510-d812-4f81-9f57-ca3025bfd590');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', 'e2fa3362-d313-42a4-ab6e-b1b86a2c0cd4');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', 'feb1fb13-49a4-4f51-be9e-382acb6ffb3b');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', 'ff3a3773-0f18-4e8e-a58f-dc9f216604a4');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', 'a88f75f3-6a63-42cc-bfca-2a83b02a17ab');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', '53b636c6-dba0-4a22-8115-28d6b7a5f78e');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', '4b09f0a1-ae9f-4507-b7d7-79fc37bb6e20');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', 'c975885b-c63a-4a46-937b-d91d203bd1df');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', '9156eddf-8323-4e52-9a72-9ec49f3cec68');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', 'c20f24c7-4e44-4d50-814d-f731ccfeae7e');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', 'fee95416-9f9f-443f-81da-0393b62067c7');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', 'f89f675e-2aef-4cee-8301-398ec38a4a1e');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', '21618d00-dab9-450c-bd15-d8d2bb3a927f');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', '0b96ce1b-7cc3-4cdd-9922-3ca77624ef47');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', '822a4bb5-b562-4184-927f-99dbb13a615a');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', 'c3c4cd43-552b-49cd-ac35-87b9ccfcd6db');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', '722d3bca-4864-4887-9877-a89b2e2cc97a');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', '9f4678b2-9ed4-420a-87f7-82a93a885fd2');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', '78185802-fcf3-4bd4-9f8b-8df589b0c47f');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', '0c6f187b-2242-42ea-8754-a86fc02d85a5');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', '53538069-6d8d-49dd-a0cb-3c46e7a115b4');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', 'e0a1f296-7b0c-440c-b092-6468fb29d003');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', 'e52194fe-1cbe-4b3d-8b71-555d908e6622');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', '1e7e3743-2e97-4a47-bc7d-3cdc416e8bcc');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', '89c97f76-991b-47f0-8f7d-30f1a52a384d');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', '49a7ce31-7d1b-4174-ae78-548269476994');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', '5a8fce0f-b607-4146-aeb5-21fff8a9d34a');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', '1f6a49d8-f080-4b88-987c-4a5c628f2bd9');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', '72249a7c-f32a-41df-8cb8-0250fe5d1096');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', '3efbc212-49cf-4ee2-8117-00adc4edc61b');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', 'dc17dc2c-34b5-4b96-955c-76e95728a427');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', '5159fb9d-b233-4db0-9c82-be784a87f1ec');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', '2bb8aac3-357d-4a9c-83ef-e1fab0be625e');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', 'd62c19c1-fbb2-42e0-b413-61f7b474d4d1');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', '095e4cb9-9ae9-4946-b8fd-17f4ed519482');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', 'b12f6a6d-9a5c-4cf5-968d-280ae07b1f5b');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', '9486cffd-4640-4ee4-be7b-8f63a440f407');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', '4de7920b-94aa-4273-a9b6-a6559ebd6ed1');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', '5f1f8695-98e1-4f33-b082-6b8bcfa1c042');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', 'e60b0707-ac2f-4a7f-93af-87c92bed85b9');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', '4bba4819-9fc8-4795-a3b7-aaeb99969678');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', '2997f3e2-e1b4-4b9c-89f1-92d01770bd5a');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', '3396c551-decb-4123-ad44-704006e47886');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', 'a51654c7-9881-41f2-ab8e-84278fe4fd0c');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', 'adebd887-9f9e-4470-b4ee-6c5253664a0c');
INSERT INTO public.role_permissions VALUES ('5424a608-45e9-4068-958e-97f37ca60627', '660f3edb-8a29-42fa-8854-c55e1c99d9e5');
INSERT INTO public.role_permissions VALUES ('273d0b4a-9825-4bc9-8a11-4773ad07757a', 'f19576cb-9201-4be2-8869-e8cb4f037616');
INSERT INTO public.role_permissions VALUES ('e2248f34-847a-48e7-bfc7-c789a087689b', 'f19576cb-9201-4be2-8869-e8cb4f037616');
INSERT INTO public.role_permissions VALUES ('92b2a793-26be-48db-bf80-a5669c951647', 'f19576cb-9201-4be2-8869-e8cb4f037616');
INSERT INTO public.role_permissions VALUES ('e2248f34-847a-48e7-bfc7-c789a087689b', '596245f3-fcd5-4f4a-adee-4e418d4cbc8f');
INSERT INTO public.role_permissions VALUES ('e2248f34-847a-48e7-bfc7-c789a087689b', '9fe2e482-2770-4e3a-958d-9b5e9b1c957e');
INSERT INTO public.role_permissions VALUES ('e2248f34-847a-48e7-bfc7-c789a087689b', 'c40c5e23-f66a-443e-94b6-65ef5de5885e');
INSERT INTO public.role_permissions VALUES ('273d0b4a-9825-4bc9-8a11-4773ad07757a', 'd9366acb-5cb7-4077-8267-3f257e3ea444');
INSERT INTO public.role_permissions VALUES ('e2248f34-847a-48e7-bfc7-c789a087689b', 'd9366acb-5cb7-4077-8267-3f257e3ea444');
INSERT INTO public.role_permissions VALUES ('92b2a793-26be-48db-bf80-a5669c951647', 'd9366acb-5cb7-4077-8267-3f257e3ea444');
INSERT INTO public.role_permissions VALUES ('e2248f34-847a-48e7-bfc7-c789a087689b', '8060035e-613e-468c-a7ee-ad644e91a065');
INSERT INTO public.role_permissions VALUES ('e2248f34-847a-48e7-bfc7-c789a087689b', '6f7757f2-347c-43ae-a433-de7d07b57170');
INSERT INTO public.role_permissions VALUES ('e2248f34-847a-48e7-bfc7-c789a087689b', 'cfaca77b-6101-45f0-9723-b936e14f263f');
INSERT INTO public.role_permissions VALUES ('273d0b4a-9825-4bc9-8a11-4773ad07757a', '181d79e8-871c-40c4-8cbc-7d2700472ae3');
INSERT INTO public.role_permissions VALUES ('e2248f34-847a-48e7-bfc7-c789a087689b', '181d79e8-871c-40c4-8cbc-7d2700472ae3');
INSERT INTO public.role_permissions VALUES ('92b2a793-26be-48db-bf80-a5669c951647', '181d79e8-871c-40c4-8cbc-7d2700472ae3');
INSERT INTO public.role_permissions VALUES ('e2248f34-847a-48e7-bfc7-c789a087689b', '59a82b80-798b-4a21-be5a-48c1c5e2c21f');
INSERT INTO public.role_permissions VALUES ('e2248f34-847a-48e7-bfc7-c789a087689b', '26d15041-b5a6-44c7-9014-b6598e184167');
INSERT INTO public.role_permissions VALUES ('e2248f34-847a-48e7-bfc7-c789a087689b', '250f680b-130e-4ae4-a3fa-13ea89ae388e');
INSERT INTO public.role_permissions VALUES ('273d0b4a-9825-4bc9-8a11-4773ad07757a', '9c3f9f07-d870-46a3-8a18-f15fa05ea29a');
INSERT INTO public.role_permissions VALUES ('92b2a793-26be-48db-bf80-a5669c951647', '9c3f9f07-d870-46a3-8a18-f15fa05ea29a');
INSERT INTO public.role_permissions VALUES ('273d0b4a-9825-4bc9-8a11-4773ad07757a', '86739854-5304-40b8-a81a-a9b0430ec042');
INSERT INTO public.role_permissions VALUES ('273d0b4a-9825-4bc9-8a11-4773ad07757a', '20e05583-4bab-4a53-bcb8-bd00104dfda5');
INSERT INTO public.role_permissions VALUES ('92b2a793-26be-48db-bf80-a5669c951647', '0b0b679e-5e22-4faf-8ea1-1d24b24f722b');
INSERT INTO public.role_permissions VALUES ('e2248f34-847a-48e7-bfc7-c789a087689b', 'c975885b-c63a-4a46-937b-d91d203bd1df');
INSERT INTO public.role_permissions VALUES ('e2248f34-847a-48e7-bfc7-c789a087689b', '9156eddf-8323-4e52-9a72-9ec49f3cec68');
INSERT INTO public.role_permissions VALUES ('e2248f34-847a-48e7-bfc7-c789a087689b', 'c20f24c7-4e44-4d50-814d-f731ccfeae7e');
INSERT INTO public.role_permissions VALUES ('e2248f34-847a-48e7-bfc7-c789a087689b', 'fee95416-9f9f-443f-81da-0393b62067c7');
INSERT INTO public.role_permissions VALUES ('273d0b4a-9825-4bc9-8a11-4773ad07757a', 'c3c4cd43-552b-49cd-ac35-87b9ccfcd6db');
INSERT INTO public.role_permissions VALUES ('e2248f34-847a-48e7-bfc7-c789a087689b', 'c3c4cd43-552b-49cd-ac35-87b9ccfcd6db');
INSERT INTO public.role_permissions VALUES ('92b2a793-26be-48db-bf80-a5669c951647', 'c3c4cd43-552b-49cd-ac35-87b9ccfcd6db');
INSERT INTO public.role_permissions VALUES ('273d0b4a-9825-4bc9-8a11-4773ad07757a', '722d3bca-4864-4887-9877-a89b2e2cc97a');
INSERT INTO public.role_permissions VALUES ('e2248f34-847a-48e7-bfc7-c789a087689b', '722d3bca-4864-4887-9877-a89b2e2cc97a');
INSERT INTO public.role_permissions VALUES ('273d0b4a-9825-4bc9-8a11-4773ad07757a', '9f4678b2-9ed4-420a-87f7-82a93a885fd2');
INSERT INTO public.role_permissions VALUES ('e2248f34-847a-48e7-bfc7-c789a087689b', '9f4678b2-9ed4-420a-87f7-82a93a885fd2');
INSERT INTO public.role_permissions VALUES ('273d0b4a-9825-4bc9-8a11-4773ad07757a', '78185802-fcf3-4bd4-9f8b-8df589b0c47f');
INSERT INTO public.role_permissions VALUES ('273d0b4a-9825-4bc9-8a11-4773ad07757a', '0c6f187b-2242-42ea-8754-a86fc02d85a5');
INSERT INTO public.role_permissions VALUES ('273d0b4a-9825-4bc9-8a11-4773ad07757a', '53538069-6d8d-49dd-a0cb-3c46e7a115b4');
INSERT INTO public.role_permissions VALUES ('92b2a793-26be-48db-bf80-a5669c951647', '53538069-6d8d-49dd-a0cb-3c46e7a115b4');
INSERT INTO public.role_permissions VALUES ('92b2a793-26be-48db-bf80-a5669c951647', 'e0a1f296-7b0c-440c-b092-6468fb29d003');
INSERT INTO public.role_permissions VALUES ('92b2a793-26be-48db-bf80-a5669c951647', 'e52194fe-1cbe-4b3d-8b71-555d908e6622');
INSERT INTO public.role_permissions VALUES ('92b2a793-26be-48db-bf80-a5669c951647', '1e7e3743-2e97-4a47-bc7d-3cdc416e8bcc');
INSERT INTO public.role_permissions VALUES ('92b2a793-26be-48db-bf80-a5669c951647', '89c97f76-991b-47f0-8f7d-30f1a52a384d');
INSERT INTO public.role_permissions VALUES ('273d0b4a-9825-4bc9-8a11-4773ad07757a', '49a7ce31-7d1b-4174-ae78-548269476994');
INSERT INTO public.role_permissions VALUES ('92b2a793-26be-48db-bf80-a5669c951647', '49a7ce31-7d1b-4174-ae78-548269476994');
INSERT INTO public.role_permissions VALUES ('273d0b4a-9825-4bc9-8a11-4773ad07757a', '5a8fce0f-b607-4146-aeb5-21fff8a9d34a');
INSERT INTO public.role_permissions VALUES ('92b2a793-26be-48db-bf80-a5669c951647', '5a8fce0f-b607-4146-aeb5-21fff8a9d34a');
INSERT INTO public.role_permissions VALUES ('273d0b4a-9825-4bc9-8a11-4773ad07757a', '1f6a49d8-f080-4b88-987c-4a5c628f2bd9');
INSERT INTO public.role_permissions VALUES ('92b2a793-26be-48db-bf80-a5669c951647', '1f6a49d8-f080-4b88-987c-4a5c628f2bd9');
INSERT INTO public.role_permissions VALUES ('92b2a793-26be-48db-bf80-a5669c951647', '72249a7c-f32a-41df-8cb8-0250fe5d1096');
INSERT INTO public.role_permissions VALUES ('273d0b4a-9825-4bc9-8a11-4773ad07757a', '3efbc212-49cf-4ee2-8117-00adc4edc61b');
INSERT INTO public.role_permissions VALUES ('92b2a793-26be-48db-bf80-a5669c951647', '3efbc212-49cf-4ee2-8117-00adc4edc61b');
INSERT INTO public.role_permissions VALUES ('273d0b4a-9825-4bc9-8a11-4773ad07757a', 'dc17dc2c-34b5-4b96-955c-76e95728a427');
INSERT INTO public.role_permissions VALUES ('92b2a793-26be-48db-bf80-a5669c951647', 'dc17dc2c-34b5-4b96-955c-76e95728a427');
INSERT INTO public.role_permissions VALUES ('e2248f34-847a-48e7-bfc7-c789a087689b', '5159fb9d-b233-4db0-9c82-be784a87f1ec');
INSERT INTO public.role_permissions VALUES ('92b2a793-26be-48db-bf80-a5669c951647', '5159fb9d-b233-4db0-9c82-be784a87f1ec');
INSERT INTO public.role_permissions VALUES ('e2248f34-847a-48e7-bfc7-c789a087689b', '2bb8aac3-357d-4a9c-83ef-e1fab0be625e');
INSERT INTO public.role_permissions VALUES ('e2248f34-847a-48e7-bfc7-c789a087689b', 'd62c19c1-fbb2-42e0-b413-61f7b474d4d1');
INSERT INTO public.role_permissions VALUES ('e2248f34-847a-48e7-bfc7-c789a087689b', '095e4cb9-9ae9-4946-b8fd-17f4ed519482');
INSERT INTO public.role_permissions VALUES ('e2248f34-847a-48e7-bfc7-c789a087689b', 'b12f6a6d-9a5c-4cf5-968d-280ae07b1f5b');
INSERT INTO public.role_permissions VALUES ('e2248f34-847a-48e7-bfc7-c789a087689b', '9486cffd-4640-4ee4-be7b-8f63a440f407');
INSERT INTO public.role_permissions VALUES ('273d0b4a-9825-4bc9-8a11-4773ad07757a', '4de7920b-94aa-4273-a9b6-a6559ebd6ed1');
INSERT INTO public.role_permissions VALUES ('e2248f34-847a-48e7-bfc7-c789a087689b', '4de7920b-94aa-4273-a9b6-a6559ebd6ed1');
INSERT INTO public.role_permissions VALUES ('92b2a793-26be-48db-bf80-a5669c951647', '4de7920b-94aa-4273-a9b6-a6559ebd6ed1');
INSERT INTO public.role_permissions VALUES ('e2248f34-847a-48e7-bfc7-c789a087689b', '5f1f8695-98e1-4f33-b082-6b8bcfa1c042');
INSERT INTO public.role_permissions VALUES ('e2248f34-847a-48e7-bfc7-c789a087689b', 'e60b0707-ac2f-4a7f-93af-87c92bed85b9');
INSERT INTO public.role_permissions VALUES ('e2248f34-847a-48e7-bfc7-c789a087689b', '4bba4819-9fc8-4795-a3b7-aaeb99969678');
INSERT INTO public.role_permissions VALUES ('e2248f34-847a-48e7-bfc7-c789a087689b', '2997f3e2-e1b4-4b9c-89f1-92d01770bd5a');
INSERT INTO public.role_permissions VALUES ('e2248f34-847a-48e7-bfc7-c789a087689b', '3396c551-decb-4123-ad44-704006e47886');
INSERT INTO public.role_permissions VALUES ('92b2a793-26be-48db-bf80-a5669c951647', 'a51654c7-9881-41f2-ab8e-84278fe4fd0c');
INSERT INTO public.role_permissions VALUES ('92b2a793-26be-48db-bf80-a5669c951647', 'adebd887-9f9e-4470-b4ee-6c5253664a0c');
INSERT INTO public.role_permissions VALUES ('e2248f34-847a-48e7-bfc7-c789a087689b', '660f3edb-8a29-42fa-8854-c55e1c99d9e5');


--
-- Data for Name: roles; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.roles VALUES ('5424a608-45e9-4068-958e-97f37ca60627', 'ADMIN', 'Quản trị viên', 'Quản trị toàn bộ hệ thống', '2026-10-15 16:08:12.697862+00', '2026-10-15 16:08:12.697862+00', 1);
INSERT INTO public.roles VALUES ('273d0b4a-9825-4bc9-8a11-4773ad07757a', 'SALES', 'Bán hàng', 'Quản lý khách hàng và xử lý đơn hàng', '2026-10-15 16:08:12.697862+00', '2026-10-15 16:08:12.697862+00', 1);
INSERT INTO public.roles VALUES ('e2248f34-847a-48e7-bfc7-c789a087689b', 'WAREHOUSE', 'Kho', 'Quản lý sản phẩm, cung ứng và kho', '2026-10-15 16:08:12.697862+00', '2026-10-15 16:08:12.697862+00', 1);
INSERT INTO public.roles VALUES ('92b2a793-26be-48db-bf80-a5669c951647', 'ACCOUNTANT', 'Kế toán', 'Đối soát thanh toán, hóa đơn và báo cáo', '2026-10-15 16:08:12.697862+00', '2026-10-15 16:08:12.697862+00', 1);
INSERT INTO public.roles VALUES ('cea1405d-53cf-4da9-b03b-952134551d35', 'CUSTOMER', 'Khách hàng', 'Truy cập dữ liệu cá nhân qua /me', '2026-10-15 16:08:12.697862+00', '2026-10-15 16:08:12.697862+00', 1);


--
-- Data for Name: stock_movements; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.stock_movements VALUES ('0885dfdb-048e-42fe-b1bd-55ea9954a1b7', '8c7318fb-5a7e-4981-bf1e-0bbb48d8a68c', 'SKU01', 'RECEIPT', 20, 20, 'GOODS_RECEIPT', 'b1d4cd87-21af-47bb-9a1b-0b3acb75b3eb', 'f2aa7748-e7cd-497e-8bab-dfb8d3429908', 'Admin Halora', NULL, '2026-10-19 09:38:44.989018+00');
INSERT INTO public.stock_movements VALUES ('336a9b8c-4e04-438b-a028-cb45b130910d', '3f96b64e-924e-4b02-8766-e9a2175b2911', 'SKU03', 'RECEIPT', 50, 50, 'GOODS_RECEIPT', '3f471bb6-ff7f-4f42-80f9-4f90e16ce3f6', 'f2aa7748-e7cd-497e-8bab-dfb8d3429908', 'Admin Halora', NULL, '2026-10-20 01:01:51.843235+00');


--
-- Data for Name: supplier_variants; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.supplier_variants VALUES ('b39d75e8-6810-4045-a13c-5ca3eb304a6d', '919397c2-4150-4e0c-a6da-b32a0fd782d6', '8c7318fb-5a7e-4981-bf1e-0bbb48d8a68c', 150000, 'ACTIVE', '2026-10-19 09:29:08.279662+00', '2026-10-19 09:29:08.279662+00', 1);
INSERT INTO public.supplier_variants VALUES ('19e6e200-69a3-4b2b-b7bb-f566a6871237', '3460159d-7df7-4bd6-b34e-f2e46e387286', '3f96b64e-924e-4b02-8766-e9a2175b2911', 160000, 'ACTIVE', '2026-10-20 01:01:05.012706+00', '2026-10-20 01:01:05.012706+00', 1);


--
-- Data for Name: suppliers; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.suppliers VALUES ('919397c2-4150-4e0c-a6da-b32a0fd782d6', 'NCC01', 'Công ty TNHH A', 'Nguyễn Văn A', '0123456789', 'contact.nva@gmail.com', 'Số 123 Đường Abc, Phường Xyz, TPHCM', 'ACTIVE', '2026-10-19 06:47:46.082483+00', '2026-10-19 06:47:46.082483+00', 1);
INSERT INTO public.suppliers VALUES ('3460159d-7df7-4bd6-b34e-f2e46e387286', 'NCC02', 'Công ty TNHH B', 'Lê Thị B', '0987654321', 'contact.ltb@gmail.com', 'Số 567 Đường Efh, Phường Klf, TPHCM', 'ACTIVE', '2026-10-20 01:00:46.036782+00', '2026-10-20 01:00:46.036782+00', 1);


--
-- Data for Name: voucher_redemptions; Type: TABLE DATA; Schema: public; Owner: -
--



--
-- Data for Name: vouchers; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.vouchers VALUES ('0fe1a5f0-3867-45e4-a7f6-d93aeb2c9da5', '8b0d1d01-27c4-432a-bd25-07db88e828ac', 'GIAMGIA01', 25.00, 100000, 50000, 10, 1, 'ACTIVE', '2026-10-20 09:20:00.910239+00', '2026-10-20 09:20:00.910239+00', 1, DEFAULT, 'PERCENT', NULL);


--
-- Name: business_code_sequence; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.business_code_sequence', 1, false);


--
-- Name: pgmigrations_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.pgmigrations_id_seq', 1, true);


--
-- Name: accounts accounts_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.accounts
    ADD CONSTRAINT accounts_code_key UNIQUE (code);


--
-- Name: accounts accounts_id_realm_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.accounts
    ADD CONSTRAINT accounts_id_realm_key UNIQUE (id, realm);


--
-- Name: accounts accounts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.accounts
    ADD CONSTRAINT accounts_pkey PRIMARY KEY (id);


--
-- Name: audit_logs audit_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_logs
    ADD CONSTRAINT audit_logs_pkey PRIMARY KEY (id);


--
-- Name: auth_sessions auth_sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auth_sessions
    ADD CONSTRAINT auth_sessions_pkey PRIMARY KEY (id);


--
-- Name: auth_sessions auth_sessions_refresh_token_hash_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auth_sessions
    ADD CONSTRAINT auth_sessions_refresh_token_hash_key UNIQUE (refresh_token_hash);


--
-- Name: banners banners_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.banners
    ADD CONSTRAINT banners_code_key UNIQUE (code);


--
-- Name: banners banners_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.banners
    ADD CONSTRAINT banners_pkey PRIMARY KEY (id);


--
-- Name: brands brands_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.brands
    ADD CONSTRAINT brands_code_key UNIQUE (code);


--
-- Name: brands brands_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.brands
    ADD CONSTRAINT brands_pkey PRIMARY KEY (id);


--
-- Name: business_code_counters business_code_counters_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.business_code_counters
    ADD CONSTRAINT business_code_counters_pkey PRIMARY KEY (prefix);


--
-- Name: cart_items cart_items_cart_id_variant_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cart_items
    ADD CONSTRAINT cart_items_cart_id_variant_id_key UNIQUE (cart_id, variant_id);


--
-- Name: cart_items cart_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cart_items
    ADD CONSTRAINT cart_items_pkey PRIMARY KEY (id);


--
-- Name: carts carts_customer_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.carts
    ADD CONSTRAINT carts_customer_id_key UNIQUE (customer_id);


--
-- Name: carts carts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.carts
    ADD CONSTRAINT carts_pkey PRIMARY KEY (id);


--
-- Name: categories categories_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.categories
    ADD CONSTRAINT categories_code_key UNIQUE (code);


--
-- Name: categories categories_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.categories
    ADD CONSTRAINT categories_pkey PRIMARY KEY (id);


--
-- Name: customer_addresses customer_addresses_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customer_addresses
    ADD CONSTRAINT customer_addresses_pkey PRIMARY KEY (id);


--
-- Name: customers customers_account_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customers
    ADD CONSTRAINT customers_account_id_key UNIQUE (account_id);


--
-- Name: customers customers_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customers
    ADD CONSTRAINT customers_code_key UNIQUE (code);


--
-- Name: customers customers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customers
    ADD CONSTRAINT customers_pkey PRIMARY KEY (id);


--
-- Name: employee_roles employee_roles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee_roles
    ADD CONSTRAINT employee_roles_pkey PRIMARY KEY (employee_id, role_id);


--
-- Name: employees employees_account_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employees
    ADD CONSTRAINT employees_account_id_key UNIQUE (account_id);


--
-- Name: employees employees_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employees
    ADD CONSTRAINT employees_code_key UNIQUE (code);


--
-- Name: employees employees_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employees
    ADD CONSTRAINT employees_pkey PRIMARY KEY (id);


--
-- Name: goods_receipt_items goods_receipt_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.goods_receipt_items
    ADD CONSTRAINT goods_receipt_items_pkey PRIMARY KEY (id);


--
-- Name: goods_receipt_items goods_receipt_items_receipt_id_variant_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.goods_receipt_items
    ADD CONSTRAINT goods_receipt_items_receipt_id_variant_id_key UNIQUE (receipt_id, variant_id);


--
-- Name: goods_receipts goods_receipts_id_supplier_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.goods_receipts
    ADD CONSTRAINT goods_receipts_id_supplier_id_key UNIQUE (id, supplier_id);


--
-- Name: goods_receipts goods_receipts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.goods_receipts
    ADD CONSTRAINT goods_receipts_pkey PRIMARY KEY (id);


--
-- Name: goods_receipts goods_receipts_receipt_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.goods_receipts
    ADD CONSTRAINT goods_receipts_receipt_code_key UNIQUE (receipt_code);


--
-- Name: idempotency_keys idempotency_keys_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.idempotency_keys
    ADD CONSTRAINT idempotency_keys_pkey PRIMARY KEY (account_id, key);


--
-- Name: inventory_adjustment_items inventory_adjustment_items_adjustment_id_variant_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_adjustment_items
    ADD CONSTRAINT inventory_adjustment_items_adjustment_id_variant_id_key UNIQUE (adjustment_id, variant_id);


--
-- Name: inventory_adjustment_items inventory_adjustment_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_adjustment_items
    ADD CONSTRAINT inventory_adjustment_items_pkey PRIMARY KEY (id);


--
-- Name: inventory_adjustments inventory_adjustments_adjustment_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_adjustments
    ADD CONSTRAINT inventory_adjustments_adjustment_code_key UNIQUE (adjustment_code);


--
-- Name: inventory_adjustments inventory_adjustments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_adjustments
    ADD CONSTRAINT inventory_adjustments_pkey PRIMARY KEY (id);


--
-- Name: inventory_balances inventory_balances_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_balances
    ADD CONSTRAINT inventory_balances_pkey PRIMARY KEY (variant_id);


--
-- Name: invoice_items invoice_items_invoice_id_variant_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoice_items
    ADD CONSTRAINT invoice_items_invoice_id_variant_id_key UNIQUE (invoice_id, variant_id);


--
-- Name: invoice_items invoice_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoice_items
    ADD CONSTRAINT invoice_items_pkey PRIMARY KEY (id);


--
-- Name: invoices invoices_invoice_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoices
    ADD CONSTRAINT invoices_invoice_code_key UNIQUE (invoice_code);


--
-- Name: invoices invoices_order_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoices
    ADD CONSTRAINT invoices_order_id_key UNIQUE (order_id);


--
-- Name: invoices invoices_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoices
    ADD CONSTRAINT invoices_pkey PRIMARY KEY (id);


--
-- Name: media_assets media_assets_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.media_assets
    ADD CONSTRAINT media_assets_pkey PRIMARY KEY (id);


--
-- Name: media_assets media_assets_storage_name_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.media_assets
    ADD CONSTRAINT media_assets_storage_name_key UNIQUE (storage_name);


--
-- Name: order_discounts order_discounts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_discounts
    ADD CONSTRAINT order_discounts_pkey PRIMARY KEY (id);


--
-- Name: order_items order_items_order_id_variant_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_items
    ADD CONSTRAINT order_items_order_id_variant_id_key UNIQUE (order_id, variant_id);


--
-- Name: order_items order_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_items
    ADD CONSTRAINT order_items_pkey PRIMARY KEY (id);


--
-- Name: order_promotion_rules order_promotion_rules_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_promotion_rules
    ADD CONSTRAINT order_promotion_rules_code_key UNIQUE (code);


--
-- Name: order_promotion_rules order_promotion_rules_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_promotion_rules
    ADD CONSTRAINT order_promotion_rules_pkey PRIMARY KEY (id);


--
-- Name: order_status_history order_status_history_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_status_history
    ADD CONSTRAINT order_status_history_pkey PRIMARY KEY (id);


--
-- Name: orders orders_order_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_order_code_key UNIQUE (order_code);


--
-- Name: orders orders_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_pkey PRIMARY KEY (id);


--
-- Name: password_reset_tokens password_reset_tokens_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.password_reset_tokens
    ADD CONSTRAINT password_reset_tokens_pkey PRIMARY KEY (id);


--
-- Name: password_reset_tokens password_reset_tokens_token_hash_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.password_reset_tokens
    ADD CONSTRAINT password_reset_tokens_token_hash_key UNIQUE (token_hash);


--
-- Name: payments payments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_pkey PRIMARY KEY (id);


--
-- Name: permissions permissions_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.permissions
    ADD CONSTRAINT permissions_code_key UNIQUE (code);


--
-- Name: permissions permissions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.permissions
    ADD CONSTRAINT permissions_pkey PRIMARY KEY (id);


--
-- Name: pgmigrations pgmigrations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pgmigrations
    ADD CONSTRAINT pgmigrations_pkey PRIMARY KEY (id);


--
-- Name: product_images product_images_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_images
    ADD CONSTRAINT product_images_pkey PRIMARY KEY (id);


--
-- Name: product_promotion_rules product_promotion_rules_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_promotion_rules
    ADD CONSTRAINT product_promotion_rules_code_key UNIQUE (code);


--
-- Name: product_promotion_rules product_promotion_rules_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_promotion_rules
    ADD CONSTRAINT product_promotion_rules_pkey PRIMARY KEY (id);


--
-- Name: product_variants product_variants_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_variants
    ADD CONSTRAINT product_variants_pkey PRIMARY KEY (id);


--
-- Name: product_variants product_variants_product_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_variants
    ADD CONSTRAINT product_variants_product_id_id_key UNIQUE (product_id, id);


--
-- Name: products products_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.products
    ADD CONSTRAINT products_code_key UNIQUE (code);


--
-- Name: products products_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.products
    ADD CONSTRAINT products_pkey PRIMARY KEY (id);


--
-- Name: products products_slug_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.products
    ADD CONSTRAINT products_slug_key UNIQUE (slug);


--
-- Name: promotion_usage promotion_usage_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.promotion_usage
    ADD CONSTRAINT promotion_usage_pkey PRIMARY KEY (id);


--
-- Name: promotion_usage promotion_usage_product_rule_id_order_rule_id_voucher_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.promotion_usage
    ADD CONSTRAINT promotion_usage_product_rule_id_order_rule_id_voucher_id_key UNIQUE NULLS NOT DISTINCT (product_rule_id, order_rule_id, voucher_id);


--
-- Name: promotions promotions_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.promotions
    ADD CONSTRAINT promotions_code_key UNIQUE (code);


--
-- Name: promotions promotions_id_type_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.promotions
    ADD CONSTRAINT promotions_id_type_unique UNIQUE (id, type);


--
-- Name: promotions promotions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.promotions
    ADD CONSTRAINT promotions_pkey PRIMARY KEY (id);


--
-- Name: refunds refunds_payment_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.refunds
    ADD CONSTRAINT refunds_payment_id_key UNIQUE (payment_id);


--
-- Name: refunds refunds_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.refunds
    ADD CONSTRAINT refunds_pkey PRIMARY KEY (id);


--
-- Name: role_permissions role_permissions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.role_permissions
    ADD CONSTRAINT role_permissions_pkey PRIMARY KEY (role_id, permission_id);


--
-- Name: roles roles_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.roles
    ADD CONSTRAINT roles_code_key UNIQUE (code);


--
-- Name: roles roles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.roles
    ADD CONSTRAINT roles_pkey PRIMARY KEY (id);


--
-- Name: stock_movements stock_movements_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_movements
    ADD CONSTRAINT stock_movements_pkey PRIMARY KEY (id);


--
-- Name: stock_movements stock_movements_variant_id_source_type_source_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_movements
    ADD CONSTRAINT stock_movements_variant_id_source_type_source_id_key UNIQUE (variant_id, source_type, source_id);


--
-- Name: supplier_variants supplier_variants_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.supplier_variants
    ADD CONSTRAINT supplier_variants_pkey PRIMARY KEY (id);


--
-- Name: supplier_variants supplier_variants_supplier_id_variant_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.supplier_variants
    ADD CONSTRAINT supplier_variants_supplier_id_variant_id_key UNIQUE (supplier_id, variant_id);


--
-- Name: suppliers suppliers_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.suppliers
    ADD CONSTRAINT suppliers_code_key UNIQUE (code);


--
-- Name: suppliers suppliers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.suppliers
    ADD CONSTRAINT suppliers_pkey PRIMARY KEY (id);


--
-- Name: voucher_redemptions voucher_redemptions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.voucher_redemptions
    ADD CONSTRAINT voucher_redemptions_pkey PRIMARY KEY (id);


--
-- Name: voucher_redemptions voucher_redemptions_voucher_id_order_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.voucher_redemptions
    ADD CONSTRAINT voucher_redemptions_voucher_id_order_id_key UNIQUE (voucher_id, order_id);


--
-- Name: vouchers vouchers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vouchers
    ADD CONSTRAINT vouchers_pkey PRIMARY KEY (id);


--
-- Name: accounts_email_realm_uq; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX accounts_email_realm_uq ON public.accounts USING btree (realm, lower(email));


--
-- Name: accounts_username_realm_uq; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX accounts_username_realm_uq ON public.accounts USING btree (realm, lower(username));


--
-- Name: audit_logs_time_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX audit_logs_time_idx ON public.audit_logs USING btree (created_at, employee_id);


--
-- Name: auth_sessions_account_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX auth_sessions_account_idx ON public.auth_sessions USING btree (account_id);


--
-- Name: auth_sessions_previous_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX auth_sessions_previous_idx ON public.auth_sessions USING btree (previous_token_hash) WHERE (previous_token_hash IS NOT NULL);


--
-- Name: banners_media_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX banners_media_idx ON public.banners USING btree (media_id);


--
-- Name: banners_status_sort_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX banners_status_sort_idx ON public.banners USING btree (status, sort_order, created_at DESC);


--
-- Name: brands_name_uq; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX brands_name_uq ON public.brands USING btree (lower(TRIM(BOTH FROM name)));


--
-- Name: brands_thumbnail_media_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX brands_thumbnail_media_idx ON public.brands USING btree (thumbnail_media_id) WHERE (thumbnail_media_id IS NOT NULL);


--
-- Name: categories_name_uq; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX categories_name_uq ON public.categories USING btree (lower(TRIM(BOTH FROM name)));


--
-- Name: customer_addresses_customer_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX customer_addresses_customer_idx ON public.customer_addresses USING btree (customer_id);


--
-- Name: customer_addresses_default_uq; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX customer_addresses_default_uq ON public.customer_addresses USING btree (customer_id) WHERE is_default;


--
-- Name: order_discounts_program_order_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX order_discounts_program_order_idx ON public.order_discounts USING btree (promotion_id, order_id);


--
-- Name: order_discounts_promotion_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX order_discounts_promotion_idx ON public.order_discounts USING btree (promotion_id);


--
-- Name: orders_customer_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX orders_customer_idx ON public.orders USING btree (customer_id, created_at DESC);


--
-- Name: orders_status_time_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX orders_status_time_idx ON public.orders USING btree (status, created_at DESC);


--
-- Name: payments_order_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX payments_order_idx ON public.payments USING btree (order_id);


--
-- Name: payments_reference_uq; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX payments_reference_uq ON public.payments USING btree (method, reference) WHERE ((status = 'SUCCEEDED'::text) AND (reference IS NOT NULL));


--
-- Name: product_images_product_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX product_images_product_idx ON public.product_images USING btree (product_id, sort_order);


--
-- Name: product_variants_sku_uq; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX product_variants_sku_uq ON public.product_variants USING btree (lower(TRIM(BOTH FROM sku)));


--
-- Name: products_brand_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX products_brand_idx ON public.products USING btree (brand_id);


--
-- Name: products_category_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX products_category_idx ON public.products USING btree (category_id);


--
-- Name: products_thumbnail_media_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX products_thumbnail_media_idx ON public.products USING btree (thumbnail_media_id) WHERE (thumbnail_media_id IS NOT NULL);


--
-- Name: promotion_usage_promotion_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX promotion_usage_promotion_idx ON public.promotion_usage USING btree (promotion_id);


--
-- Name: refunds_order_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX refunds_order_idx ON public.refunds USING btree (order_id);


--
-- Name: stock_movements_variant_time_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX stock_movements_variant_time_idx ON public.stock_movements USING btree (variant_id, created_at);


--
-- Name: voucher_redemptions_usage_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX voucher_redemptions_usage_idx ON public.voucher_redemptions USING btree (voucher_id, customer_id, status);


--
-- Name: vouchers_code_uq; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX vouchers_code_uq ON public.vouchers USING btree (lower(TRIM(BOTH FROM code)));


--
-- Name: banners banners_track_code; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER banners_track_code BEFORE INSERT OR UPDATE OF code ON public.banners FOR EACH ROW EXECUTE FUNCTION public.halora_track_code('code', 'BN');


--
-- Name: order_discounts remember_promotion_usage; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER remember_promotion_usage AFTER INSERT ON public.order_discounts FOR EACH ROW EXECUTE FUNCTION public.halora_remember_promotion_usage();


--
-- Name: accounts touch_version; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER touch_version BEFORE UPDATE ON public.accounts FOR EACH ROW EXECUTE FUNCTION public.halora_touch();


--
-- Name: banners touch_version; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER touch_version BEFORE UPDATE ON public.banners FOR EACH ROW EXECUTE FUNCTION public.halora_touch();


--
-- Name: brands touch_version; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER touch_version BEFORE UPDATE ON public.brands FOR EACH ROW EXECUTE FUNCTION public.halora_touch();


--
-- Name: carts touch_version; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER touch_version BEFORE UPDATE ON public.carts FOR EACH ROW EXECUTE FUNCTION public.halora_touch();


--
-- Name: categories touch_version; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER touch_version BEFORE UPDATE ON public.categories FOR EACH ROW EXECUTE FUNCTION public.halora_touch();


--
-- Name: customer_addresses touch_version; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER touch_version BEFORE UPDATE ON public.customer_addresses FOR EACH ROW EXECUTE FUNCTION public.halora_touch();


--
-- Name: customers touch_version; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER touch_version BEFORE UPDATE ON public.customers FOR EACH ROW EXECUTE FUNCTION public.halora_touch();


--
-- Name: employees touch_version; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER touch_version BEFORE UPDATE ON public.employees FOR EACH ROW EXECUTE FUNCTION public.halora_touch();


--
-- Name: goods_receipts touch_version; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER touch_version BEFORE UPDATE ON public.goods_receipts FOR EACH ROW EXECUTE FUNCTION public.halora_touch();


--
-- Name: inventory_adjustments touch_version; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER touch_version BEFORE UPDATE ON public.inventory_adjustments FOR EACH ROW EXECUTE FUNCTION public.halora_touch();


--
-- Name: invoices touch_version; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER touch_version BEFORE UPDATE ON public.invoices FOR EACH ROW EXECUTE FUNCTION public.halora_touch();


--
-- Name: order_promotion_rules touch_version; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER touch_version BEFORE UPDATE ON public.order_promotion_rules FOR EACH ROW EXECUTE FUNCTION public.halora_touch();


--
-- Name: orders touch_version; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER touch_version BEFORE UPDATE ON public.orders FOR EACH ROW EXECUTE FUNCTION public.halora_touch();


--
-- Name: product_images touch_version; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER touch_version BEFORE UPDATE ON public.product_images FOR EACH ROW EXECUTE FUNCTION public.halora_touch();


--
-- Name: product_promotion_rules touch_version; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER touch_version BEFORE UPDATE ON public.product_promotion_rules FOR EACH ROW EXECUTE FUNCTION public.halora_touch();


--
-- Name: product_variants touch_version; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER touch_version BEFORE UPDATE ON public.product_variants FOR EACH ROW EXECUTE FUNCTION public.halora_touch();


--
-- Name: products touch_version; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER touch_version BEFORE UPDATE ON public.products FOR EACH ROW EXECUTE FUNCTION public.halora_touch();


--
-- Name: promotions touch_version; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER touch_version BEFORE UPDATE ON public.promotions FOR EACH ROW EXECUTE FUNCTION public.halora_touch();


--
-- Name: roles touch_version; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER touch_version BEFORE UPDATE ON public.roles FOR EACH ROW EXECUTE FUNCTION public.halora_touch();


--
-- Name: supplier_variants touch_version; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER touch_version BEFORE UPDATE ON public.supplier_variants FOR EACH ROW EXECUTE FUNCTION public.halora_touch();


--
-- Name: suppliers touch_version; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER touch_version BEFORE UPDATE ON public.suppliers FOR EACH ROW EXECUTE FUNCTION public.halora_touch();


--
-- Name: vouchers touch_version; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER touch_version BEFORE UPDATE ON public.vouchers FOR EACH ROW EXECUTE FUNCTION public.halora_touch();


--
-- Name: accounts track_business_code; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER track_business_code AFTER INSERT OR UPDATE OF code ON public.accounts FOR EACH ROW EXECUTE FUNCTION public.halora_track_code('code', 'TK');


--
-- Name: brands track_business_code; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER track_business_code AFTER INSERT OR UPDATE OF code ON public.brands FOR EACH ROW EXECUTE FUNCTION public.halora_track_code('code', 'TH');


--
-- Name: categories track_business_code; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER track_business_code AFTER INSERT OR UPDATE OF code ON public.categories FOR EACH ROW EXECUTE FUNCTION public.halora_track_code('code', 'LSP');


--
-- Name: customers track_business_code; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER track_business_code AFTER INSERT OR UPDATE OF code ON public.customers FOR EACH ROW EXECUTE FUNCTION public.halora_track_code('code', 'KH');


--
-- Name: employees track_business_code; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER track_business_code AFTER INSERT OR UPDATE OF code ON public.employees FOR EACH ROW EXECUTE FUNCTION public.halora_track_code('code', 'NV');


--
-- Name: goods_receipts track_business_code; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER track_business_code AFTER INSERT OR UPDATE OF receipt_code ON public.goods_receipts FOR EACH ROW EXECUTE FUNCTION public.halora_track_code('receipt_code', 'PN');


--
-- Name: inventory_adjustments track_business_code; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER track_business_code AFTER INSERT OR UPDATE OF adjustment_code ON public.inventory_adjustments FOR EACH ROW EXECUTE FUNCTION public.halora_track_code('adjustment_code', 'DC');


--
-- Name: invoices track_business_code; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER track_business_code AFTER INSERT OR UPDATE OF invoice_code ON public.invoices FOR EACH ROW EXECUTE FUNCTION public.halora_track_code('invoice_code', 'HD');


--
-- Name: order_promotion_rules track_business_code; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER track_business_code AFTER INSERT OR UPDATE OF code ON public.order_promotion_rules FOR EACH ROW EXECUTE FUNCTION public.halora_track_code('code', 'KMHD');


--
-- Name: orders track_business_code; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER track_business_code AFTER INSERT OR UPDATE OF order_code ON public.orders FOR EACH ROW EXECUTE FUNCTION public.halora_track_code('order_code', 'DH');


--
-- Name: product_promotion_rules track_business_code; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER track_business_code AFTER INSERT OR UPDATE OF code ON public.product_promotion_rules FOR EACH ROW EXECUTE FUNCTION public.halora_track_code('code', 'KMSP');


--
-- Name: product_variants track_business_code; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER track_business_code AFTER INSERT OR UPDATE OF sku ON public.product_variants FOR EACH ROW EXECUTE FUNCTION public.halora_track_code('sku', 'SKU');


--
-- Name: products track_business_code; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER track_business_code AFTER INSERT OR UPDATE OF code ON public.products FOR EACH ROW EXECUTE FUNCTION public.halora_track_code('code', 'SP');


--
-- Name: promotions track_business_code; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER track_business_code AFTER INSERT OR UPDATE OF code ON public.promotions FOR EACH ROW EXECUTE FUNCTION public.halora_track_code('code', 'KM');


--
-- Name: suppliers track_business_code; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER track_business_code AFTER INSERT OR UPDATE OF code ON public.suppliers FOR EACH ROW EXECUTE FUNCTION public.halora_track_code('code', 'NCC');


--
-- Name: vouchers track_business_code; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER track_business_code AFTER INSERT OR UPDATE OF code ON public.vouchers FOR EACH ROW EXECUTE FUNCTION public.halora_track_code('code', 'VC');


--
-- Name: audit_logs audit_logs_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_logs
    ADD CONSTRAINT audit_logs_account_id_fkey FOREIGN KEY (account_id) REFERENCES public.accounts(id) ON DELETE RESTRICT;


--
-- Name: audit_logs audit_logs_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_logs
    ADD CONSTRAINT audit_logs_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.employees(id) ON DELETE RESTRICT;


--
-- Name: auth_sessions auth_sessions_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auth_sessions
    ADD CONSTRAINT auth_sessions_account_id_fkey FOREIGN KEY (account_id) REFERENCES public.accounts(id) ON DELETE CASCADE;


--
-- Name: banners banners_media_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.banners
    ADD CONSTRAINT banners_media_id_fkey FOREIGN KEY (media_id) REFERENCES public.media_assets(id) ON DELETE RESTRICT;


--
-- Name: brands brands_thumbnail_media_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.brands
    ADD CONSTRAINT brands_thumbnail_media_id_fkey FOREIGN KEY (thumbnail_media_id) REFERENCES public.media_assets(id) ON DELETE RESTRICT;


--
-- Name: cart_items cart_items_cart_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cart_items
    ADD CONSTRAINT cart_items_cart_id_fkey FOREIGN KEY (cart_id) REFERENCES public.carts(id) ON DELETE CASCADE;


--
-- Name: cart_items cart_items_product_id_variant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cart_items
    ADD CONSTRAINT cart_items_product_id_variant_id_fkey FOREIGN KEY (product_id, variant_id) REFERENCES public.product_variants(product_id, id) ON DELETE RESTRICT;


--
-- Name: carts carts_customer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.carts
    ADD CONSTRAINT carts_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.customers(id) ON DELETE CASCADE;


--
-- Name: customer_addresses customer_addresses_customer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customer_addresses
    ADD CONSTRAINT customer_addresses_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.customers(id) ON DELETE CASCADE;


--
-- Name: customers customers_account_id_account_realm_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customers
    ADD CONSTRAINT customers_account_id_account_realm_fkey FOREIGN KEY (account_id, account_realm) REFERENCES public.accounts(id, realm) ON DELETE RESTRICT;


--
-- Name: employee_roles employee_roles_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee_roles
    ADD CONSTRAINT employee_roles_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.employees(id) ON DELETE CASCADE;


--
-- Name: employee_roles employee_roles_role_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee_roles
    ADD CONSTRAINT employee_roles_role_id_fkey FOREIGN KEY (role_id) REFERENCES public.roles(id) ON DELETE RESTRICT;


--
-- Name: employees employees_account_id_account_realm_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employees
    ADD CONSTRAINT employees_account_id_account_realm_fkey FOREIGN KEY (account_id, account_realm) REFERENCES public.accounts(id, realm) ON DELETE RESTRICT;


--
-- Name: goods_receipt_items goods_receipt_items_product_id_variant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.goods_receipt_items
    ADD CONSTRAINT goods_receipt_items_product_id_variant_id_fkey FOREIGN KEY (product_id, variant_id) REFERENCES public.product_variants(product_id, id) ON DELETE RESTRICT;


--
-- Name: goods_receipt_items goods_receipt_items_receipt_id_supplier_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.goods_receipt_items
    ADD CONSTRAINT goods_receipt_items_receipt_id_supplier_id_fkey FOREIGN KEY (receipt_id, supplier_id) REFERENCES public.goods_receipts(id, supplier_id) ON DELETE CASCADE;


--
-- Name: goods_receipt_items goods_receipt_items_supplier_id_variant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.goods_receipt_items
    ADD CONSTRAINT goods_receipt_items_supplier_id_variant_id_fkey FOREIGN KEY (supplier_id, variant_id) REFERENCES public.supplier_variants(supplier_id, variant_id) ON DELETE RESTRICT;


--
-- Name: goods_receipts goods_receipts_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.goods_receipts
    ADD CONSTRAINT goods_receipts_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.employees(id) ON DELETE RESTRICT;


--
-- Name: goods_receipts goods_receipts_supplier_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.goods_receipts
    ADD CONSTRAINT goods_receipts_supplier_id_fkey FOREIGN KEY (supplier_id) REFERENCES public.suppliers(id) ON DELETE RESTRICT;


--
-- Name: idempotency_keys idempotency_keys_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.idempotency_keys
    ADD CONSTRAINT idempotency_keys_account_id_fkey FOREIGN KEY (account_id) REFERENCES public.accounts(id) ON DELETE RESTRICT;


--
-- Name: inventory_adjustment_items inventory_adjustment_items_adjustment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_adjustment_items
    ADD CONSTRAINT inventory_adjustment_items_adjustment_id_fkey FOREIGN KEY (adjustment_id) REFERENCES public.inventory_adjustments(id) ON DELETE CASCADE;


--
-- Name: inventory_adjustment_items inventory_adjustment_items_variant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_adjustment_items
    ADD CONSTRAINT inventory_adjustment_items_variant_id_fkey FOREIGN KEY (variant_id) REFERENCES public.product_variants(id) ON DELETE RESTRICT;


--
-- Name: inventory_adjustments inventory_adjustments_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_adjustments
    ADD CONSTRAINT inventory_adjustments_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.employees(id) ON DELETE RESTRICT;


--
-- Name: inventory_balances inventory_balances_variant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_balances
    ADD CONSTRAINT inventory_balances_variant_id_fkey FOREIGN KEY (variant_id) REFERENCES public.product_variants(id) ON DELETE RESTRICT;


--
-- Name: invoice_items invoice_items_invoice_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoice_items
    ADD CONSTRAINT invoice_items_invoice_id_fkey FOREIGN KEY (invoice_id) REFERENCES public.invoices(id) ON DELETE CASCADE;


--
-- Name: invoice_items invoice_items_product_id_variant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoice_items
    ADD CONSTRAINT invoice_items_product_id_variant_id_fkey FOREIGN KEY (product_id, variant_id) REFERENCES public.product_variants(product_id, id) ON DELETE RESTRICT;


--
-- Name: invoices invoices_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoices
    ADD CONSTRAINT invoices_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.employees(id) ON DELETE RESTRICT;


--
-- Name: invoices invoices_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoices
    ADD CONSTRAINT invoices_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE RESTRICT;


--
-- Name: media_assets media_assets_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.media_assets
    ADD CONSTRAINT media_assets_account_id_fkey FOREIGN KEY (account_id) REFERENCES public.accounts(id) ON DELETE RESTRICT;


--
-- Name: order_discounts order_discounts_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_discounts
    ADD CONSTRAINT order_discounts_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE CASCADE;


--
-- Name: order_discounts order_discounts_order_id_variant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_discounts
    ADD CONSTRAINT order_discounts_order_id_variant_id_fkey FOREIGN KEY (order_id, variant_id) REFERENCES public.order_items(order_id, variant_id) ON DELETE CASCADE;


--
-- Name: order_discounts order_discounts_order_rule_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_discounts
    ADD CONSTRAINT order_discounts_order_rule_id_fkey FOREIGN KEY (order_rule_id) REFERENCES public.order_promotion_rules(id) ON DELETE RESTRICT;


--
-- Name: order_discounts order_discounts_product_rule_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_discounts
    ADD CONSTRAINT order_discounts_product_rule_id_fkey FOREIGN KEY (product_rule_id) REFERENCES public.product_promotion_rules(id) ON DELETE RESTRICT;


--
-- Name: order_discounts order_discounts_promotion_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_discounts
    ADD CONSTRAINT order_discounts_promotion_id_fkey FOREIGN KEY (promotion_id) REFERENCES public.promotions(id) ON DELETE RESTRICT;


--
-- Name: order_discounts order_discounts_voucher_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_discounts
    ADD CONSTRAINT order_discounts_voucher_id_fkey FOREIGN KEY (voucher_id) REFERENCES public.vouchers(id) ON DELETE RESTRICT;


--
-- Name: order_items order_items_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_items
    ADD CONSTRAINT order_items_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE CASCADE;


--
-- Name: order_items order_items_product_id_variant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_items
    ADD CONSTRAINT order_items_product_id_variant_id_fkey FOREIGN KEY (product_id, variant_id) REFERENCES public.product_variants(product_id, id) ON DELETE RESTRICT;


--
-- Name: order_items order_items_product_promotion_rule_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_items
    ADD CONSTRAINT order_items_product_promotion_rule_id_fkey FOREIGN KEY (product_promotion_rule_id) REFERENCES public.product_promotion_rules(id) ON DELETE RESTRICT;


--
-- Name: order_promotion_rules order_promotion_rules_promotion_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_promotion_rules
    ADD CONSTRAINT order_promotion_rules_promotion_id_fkey FOREIGN KEY (promotion_id) REFERENCES public.promotions(id) ON DELETE RESTRICT;


--
-- Name: order_promotion_rules order_rules_promotion_type_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_promotion_rules
    ADD CONSTRAINT order_rules_promotion_type_fk FOREIGN KEY (promotion_id, promotion_type) REFERENCES public.promotions(id, type) ON UPDATE RESTRICT ON DELETE RESTRICT;


--
-- Name: order_status_history order_status_history_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_status_history
    ADD CONSTRAINT order_status_history_account_id_fkey FOREIGN KEY (account_id) REFERENCES public.accounts(id) ON DELETE RESTRICT;


--
-- Name: order_status_history order_status_history_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_status_history
    ADD CONSTRAINT order_status_history_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE CASCADE;


--
-- Name: orders orders_customer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.customers(id) ON DELETE RESTRICT;


--
-- Name: password_reset_tokens password_reset_tokens_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.password_reset_tokens
    ADD CONSTRAINT password_reset_tokens_account_id_fkey FOREIGN KEY (account_id) REFERENCES public.accounts(id) ON DELETE CASCADE;


--
-- Name: payments payments_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.accounts(id) ON DELETE RESTRICT;


--
-- Name: payments payments_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE RESTRICT;


--
-- Name: product_images product_images_media_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_images
    ADD CONSTRAINT product_images_media_id_fkey FOREIGN KEY (media_id) REFERENCES public.media_assets(id) ON DELETE RESTRICT;


--
-- Name: product_images product_images_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_images
    ADD CONSTRAINT product_images_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE RESTRICT;


--
-- Name: product_images product_images_product_id_variant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_images
    ADD CONSTRAINT product_images_product_id_variant_id_fkey FOREIGN KEY (product_id, variant_id) REFERENCES public.product_variants(product_id, id) ON DELETE RESTRICT;


--
-- Name: product_promotion_rules product_promotion_rules_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_promotion_rules
    ADD CONSTRAINT product_promotion_rules_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE RESTRICT;


--
-- Name: product_promotion_rules product_promotion_rules_product_id_variant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_promotion_rules
    ADD CONSTRAINT product_promotion_rules_product_id_variant_id_fkey FOREIGN KEY (product_id, variant_id) REFERENCES public.product_variants(product_id, id) ON DELETE RESTRICT;


--
-- Name: product_promotion_rules product_promotion_rules_promotion_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_promotion_rules
    ADD CONSTRAINT product_promotion_rules_promotion_id_fkey FOREIGN KEY (promotion_id) REFERENCES public.promotions(id) ON DELETE RESTRICT;


--
-- Name: product_promotion_rules product_rules_promotion_type_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_promotion_rules
    ADD CONSTRAINT product_rules_promotion_type_fk FOREIGN KEY (promotion_id, promotion_type) REFERENCES public.promotions(id, type) ON UPDATE RESTRICT ON DELETE RESTRICT;


--
-- Name: product_variants product_variants_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_variants
    ADD CONSTRAINT product_variants_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE RESTRICT;


--
-- Name: products products_brand_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.products
    ADD CONSTRAINT products_brand_id_fkey FOREIGN KEY (brand_id) REFERENCES public.brands(id) ON DELETE RESTRICT;


--
-- Name: products products_category_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.products
    ADD CONSTRAINT products_category_id_fkey FOREIGN KEY (category_id) REFERENCES public.categories(id) ON DELETE RESTRICT;


--
-- Name: products products_thumbnail_media_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.products
    ADD CONSTRAINT products_thumbnail_media_id_fkey FOREIGN KEY (thumbnail_media_id) REFERENCES public.media_assets(id) ON DELETE RESTRICT;


--
-- Name: promotion_usage promotion_usage_first_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.promotion_usage
    ADD CONSTRAINT promotion_usage_first_order_id_fkey FOREIGN KEY (first_order_id) REFERENCES public.orders(id) ON DELETE RESTRICT;


--
-- Name: promotion_usage promotion_usage_order_rule_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.promotion_usage
    ADD CONSTRAINT promotion_usage_order_rule_id_fkey FOREIGN KEY (order_rule_id) REFERENCES public.order_promotion_rules(id) ON DELETE RESTRICT;


--
-- Name: promotion_usage promotion_usage_product_rule_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.promotion_usage
    ADD CONSTRAINT promotion_usage_product_rule_id_fkey FOREIGN KEY (product_rule_id) REFERENCES public.product_promotion_rules(id) ON DELETE RESTRICT;


--
-- Name: promotion_usage promotion_usage_promotion_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.promotion_usage
    ADD CONSTRAINT promotion_usage_promotion_id_fkey FOREIGN KEY (promotion_id) REFERENCES public.promotions(id) ON DELETE RESTRICT;


--
-- Name: promotion_usage promotion_usage_voucher_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.promotion_usage
    ADD CONSTRAINT promotion_usage_voucher_id_fkey FOREIGN KEY (voucher_id) REFERENCES public.vouchers(id) ON DELETE RESTRICT;


--
-- Name: refunds refunds_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.refunds
    ADD CONSTRAINT refunds_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE RESTRICT;


--
-- Name: refunds refunds_payment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.refunds
    ADD CONSTRAINT refunds_payment_id_fkey FOREIGN KEY (payment_id) REFERENCES public.payments(id) ON DELETE RESTRICT;


--
-- Name: role_permissions role_permissions_permission_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.role_permissions
    ADD CONSTRAINT role_permissions_permission_id_fkey FOREIGN KEY (permission_id) REFERENCES public.permissions(id) ON DELETE RESTRICT;


--
-- Name: role_permissions role_permissions_role_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.role_permissions
    ADD CONSTRAINT role_permissions_role_id_fkey FOREIGN KEY (role_id) REFERENCES public.roles(id) ON DELETE CASCADE;


--
-- Name: stock_movements stock_movements_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_movements
    ADD CONSTRAINT stock_movements_account_id_fkey FOREIGN KEY (account_id) REFERENCES public.accounts(id) ON DELETE RESTRICT;


--
-- Name: stock_movements stock_movements_variant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_movements
    ADD CONSTRAINT stock_movements_variant_id_fkey FOREIGN KEY (variant_id) REFERENCES public.product_variants(id) ON DELETE RESTRICT;


--
-- Name: supplier_variants supplier_variants_supplier_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.supplier_variants
    ADD CONSTRAINT supplier_variants_supplier_id_fkey FOREIGN KEY (supplier_id) REFERENCES public.suppliers(id) ON DELETE RESTRICT;


--
-- Name: supplier_variants supplier_variants_variant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.supplier_variants
    ADD CONSTRAINT supplier_variants_variant_id_fkey FOREIGN KEY (variant_id) REFERENCES public.product_variants(id) ON DELETE RESTRICT;


--
-- Name: voucher_redemptions voucher_redemptions_customer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.voucher_redemptions
    ADD CONSTRAINT voucher_redemptions_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.customers(id) ON DELETE RESTRICT;


--
-- Name: voucher_redemptions voucher_redemptions_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.voucher_redemptions
    ADD CONSTRAINT voucher_redemptions_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE RESTRICT;


--
-- Name: voucher_redemptions voucher_redemptions_voucher_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.voucher_redemptions
    ADD CONSTRAINT voucher_redemptions_voucher_id_fkey FOREIGN KEY (voucher_id) REFERENCES public.vouchers(id) ON DELETE RESTRICT;


--
-- Name: vouchers vouchers_promotion_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vouchers
    ADD CONSTRAINT vouchers_promotion_id_fkey FOREIGN KEY (promotion_id) REFERENCES public.promotions(id) ON DELETE RESTRICT;


--
-- Name: vouchers vouchers_promotion_type_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vouchers
    ADD CONSTRAINT vouchers_promotion_type_fk FOREIGN KEY (promotion_id, promotion_type) REFERENCES public.promotions(id, type) ON UPDATE RESTRICT ON DELETE RESTRICT;


--
-- PostgreSQL database dump complete
--



-- BEGIN account permission overrides
CREATE TABLE public.account_permission_overrides (
    account_id uuid NOT NULL,
    account_realm text DEFAULT 'STAFF'::text NOT NULL,
    permission_id uuid NOT NULL,
    effect text NOT NULL,
    CONSTRAINT account_permission_overrides_pkey PRIMARY KEY (account_id, permission_id),
    CONSTRAINT account_permission_overrides_staff_check CHECK (account_realm = 'STAFF'),
    CONSTRAINT account_permission_overrides_effect_check CHECK (effect IN ('ALLOW', 'DENY')),
    CONSTRAINT account_permission_overrides_account_fk FOREIGN KEY (account_id, account_realm) REFERENCES public.accounts(id, realm) ON DELETE CASCADE,
    CONSTRAINT account_permission_overrides_permission_fk FOREIGN KEY (permission_id) REFERENCES public.permissions(id) ON DELETE RESTRICT
);
-- END account permission overrides

-- Adoptable baseline for this complete snapshot; do not retain the source database checksum.
INSERT INTO public.pgmigrations (id, name, run_on) VALUES (1, 'schema.sql', CURRENT_TIMESTAMP);
SELECT pg_catalog.setval('public.pgmigrations_id_seq', 1, true);
SET search_path = public;
