-- Up Migration
-- System permissions for banner management
INSERT INTO permissions(code,name,description) VALUES
 ('banners.read','banners.read','Quyền hệ thống Halora: banners.read'),
 ('banners.create','banners.create','Quyền hệ thống Halora: banners.create'),
 ('banners.update','banners.update','Quyền hệ thống Halora: banners.update'),
 ('banners.delete','banners.delete','Quyền hệ thống Halora: banners.delete')
ON CONFLICT (code) DO NOTHING;

-- Grant permissions to ADMIN and SALES
INSERT INTO role_permissions(role_id,permission_id)
 SELECT r.id,p.id FROM roles r CROSS JOIN permissions p
 WHERE (r.code='ADMIN' AND p.code LIKE 'banners.%')
    OR (r.code='SALES' AND p.code LIKE 'banners.%')
ON CONFLICT DO NOTHING;

-- Business code counter for banners (BN prefix)
INSERT INTO business_code_counters(prefix,last_value) VALUES('BN',0) ON CONFLICT DO NOTHING;

-- Banners table
CREATE TABLE banners (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 code text NOT NULL DEFAULT halora_code('BN'),
 title text NOT NULL,
 subtitle text,
 media_id uuid NOT NULL REFERENCES media_assets(id) ON DELETE RESTRICT,
 link_url text,
 sort_order integer NOT NULL DEFAULT 0,
 status text NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE','INACTIVE')),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 version integer NOT NULL DEFAULT 1,
 CONSTRAINT banners_business_code_format CHECK(code ~ '^BN[0-9]{2,}$'),
 CONSTRAINT banners_code_key UNIQUE(code)
);

CREATE INDEX banners_media_idx ON banners(media_id);
CREATE INDEX banners_status_sort_idx ON banners(status, sort_order ASC, created_at DESC);

-- Automatic versioning & tracking triggers
CREATE TRIGGER touch_version BEFORE UPDATE ON banners FOR EACH ROW EXECUTE FUNCTION halora_touch();
CREATE TRIGGER banners_track_code BEFORE INSERT OR UPDATE OF code ON banners FOR EACH ROW EXECUTE FUNCTION halora_track_code('code','BN');

-- API views
CREATE VIEW api_banners AS
 SELECT b.id,b.code,b.title,b.subtitle,b.media_id,b.link_url,b.sort_order,b.status,b.created_at,b.updated_at,b.version,
        m.url AS image_url
 FROM banners b
 JOIN media_assets m ON m.id=b.media_id;

CREATE VIEW api_public_banners AS
 SELECT b.id,b.code,b.title,b.subtitle,b.link_url,b.sort_order,b.status,b.created_at,
        m.url AS image_url
 FROM banners b
 JOIN media_assets m ON m.id=b.media_id
 WHERE b.status='ACTIVE';

-- Down Migration
DO $$ BEGIN RAISE EXCEPTION 'Dynamic banners cannot be reverted automatically'; END $$;
