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
    CONSTRAINT vouchers_code_length CHECK ((length(btrim(code)) BETWEEN 1 AND 255)),
    CONSTRAINT vouchers_check CHECK ((((discount_type = 'PERCENT'::text) AND (discount_amount IS NULL)) OR ((discount_type = 'FIXED'::text) AND (discount_amount IS NOT NULL) AND ((discount_percent)::numeric = (0)::numeric)))),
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



-- System configuration only.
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
-- Data for Name: business_code_counters; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.business_code_counters VALUES ('TK', 0);
INSERT INTO public.business_code_counters VALUES ('KH', 0);
INSERT INTO public.business_code_counters VALUES ('NV', 0);
INSERT INTO public.business_code_counters VALUES ('LSP', 0);
INSERT INTO public.business_code_counters VALUES ('TH', 0);
INSERT INTO public.business_code_counters VALUES ('SP', 0);
INSERT INTO public.business_code_counters VALUES ('SKU', 0);
INSERT INTO public.business_code_counters VALUES ('NCC', 0);
INSERT INTO public.business_code_counters VALUES ('DH', 0);
INSERT INTO public.business_code_counters VALUES ('HD', 0);
INSERT INTO public.business_code_counters VALUES ('PN', 0);
INSERT INTO public.business_code_counters VALUES ('DC', 0);
INSERT INTO public.business_code_counters VALUES ('BN', 0);
INSERT INTO public.business_code_counters VALUES ('KMSP', 0);
INSERT INTO public.business_code_counters VALUES ('KMHD', 0);
INSERT INTO public.business_code_counters VALUES ('KM', 0);
INSERT INTO public.business_code_counters VALUES ('VC', 0);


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
-- Data for Name: roles; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.roles VALUES ('5424a608-45e9-4068-958e-97f37ca60627', 'ADMIN', 'Quản trị viên', 'Quản trị toàn bộ hệ thống', '2026-10-15 16:08:12.697862+00', '2026-10-15 16:08:12.697862+00', 1);
INSERT INTO public.roles VALUES ('273d0b4a-9825-4bc9-8a11-4773ad07757a', 'SALES', 'Bán hàng', 'Quản lý khách hàng và xử lý đơn hàng', '2026-10-15 16:08:12.697862+00', '2026-10-15 16:08:12.697862+00', 1);
INSERT INTO public.roles VALUES ('e2248f34-847a-48e7-bfc7-c789a087689b', 'WAREHOUSE', 'Kho', 'Quản lý sản phẩm, cung ứng và kho', '2026-10-15 16:08:12.697862+00', '2026-10-15 16:08:12.697862+00', 1);
INSERT INTO public.roles VALUES ('92b2a793-26be-48db-bf80-a5669c951647', 'ACCOUNTANT', 'Kế toán', 'Đối soát thanh toán, hóa đơn và báo cáo', '2026-10-15 16:08:12.697862+00', '2026-10-15 16:08:12.697862+00', 1);
INSERT INTO public.roles VALUES ('cea1405d-53cf-4da9-b03b-952134551d35', 'CUSTOMER', 'Khách hàng', 'Truy cập dữ liệu cá nhân qua /me', '2026-10-15 16:08:12.697862+00', '2026-10-15 16:08:12.697862+00', 1);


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
-- PostgreSQL database dump complete
--



INSERT INTO public.pgmigrations (id, name, run_on) VALUES (1, 'schema.sql', CURRENT_TIMESTAMP);
SELECT pg_catalog.setval('public.pgmigrations_id_seq', 1, true);
SET search_path = public;
