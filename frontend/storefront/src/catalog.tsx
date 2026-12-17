const categoryIcons: Record<string, string> = {
  LSP01: '🧴',
  LSP02: '💄',
  LSP03: '🧼',
  LSP04: '💆‍♀️',
  LSP05: '🌸',
  LSP06: '🪞',
  LSP07: '🎁',
};

import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { api, queryClient } from './api';
import { useAuth } from './auth';
import { ErrorNotice, money, Pager, Photo, ProductCard, productPrice, State, Title } from './ui';
import { usePublicCatalog, usePublicProducts } from './catalog-memory';
import { PersonalRecommendations, RelatedProducts } from './ai';
import { BannerCarousel, ValuePropositions } from './banner';

export function Home() {
  const snapshot = usePublicCatalog();
  const auth = useAuth();
  const categories = { ...snapshot, data: snapshot.data && { data: snapshot.data.categories.slice(0, 8) } };
  const featured = usePublicProducts({ isFeatured: true, limit: 8 });
  const latest = usePublicProducts({ limit: 8, sortBy: 'createdAt', sortOrder: 'desc' });
  const brands = { ...snapshot, data: snapshot.data && { data: snapshot.data.brands.slice(0, 12) } };
  return <>
    <BannerCarousel />
    <ValuePropositions />
    <section>
      <div className="section-heading">
        <div>
          <span className="section-eyebrow">DANH MỤC TUYỂN CHỌN</span>
          <h2>Loại sản phẩm</h2>
        </div>
        <Link to="/categories">Xem tất cả danh mục →</Link>
      </div>
      <State loading={categories.isPending} error={categories.error} retry={categories.refetch} empty={categories.data?.data.length === 0 && 'Chưa có loại sản phẩm.'}>
        <div className="category-grid">
          {categories.data?.data.map(c => (
            <Link className="category-card" key={c.id} to={`/products?categoryId=${c.id}`}>
              <div className="category-icon-wrap">{categoryIcons[c.code] || '✨'}</div>
              <span className="category-code">{c.code}</span>
              <h3>{c.name}</h3>
              <span className="category-arrow" aria-hidden="true">Khám phá →</span>
            </Link>
          ))}
        </div>
      </State>
    </section>

    <section>
      <div className="section-heading">
        <div>
          <span className="section-eyebrow">ĐƯỢC YÊU THÍCH NHẤT</span>
          <h2>Sản phẩm nổi bật</h2>
        </div>
        <Link to="/products?isFeatured=true">Xem tất cả →</Link>
      </div>
      <ErrorNotice cached error={featured.data && featured.error} retry={featured.refetch} />
      <State loading={featured.isPending} error={!featured.data && featured.error} retry={featured.refetch} empty={featured.data?.data.length === 0 && 'Chưa có sản phẩm nổi bật.'}>
        <div className="product-grid">
          {featured.data?.data.map(p => <ProductCard key={p.id} product={p} />)}
        </div>
      </State>
    </section>

    <section>
      <div className="section-heading">
        <div>
          <span className="section-eyebrow">MỸ PHẨM MỚI CẬP BẾN</span>
          <h2>Mới tại Halora</h2>
        </div>
        <Link to="/products">Xem tất cả →</Link>
      </div>
      <ErrorNotice cached error={latest.data && latest.error} retry={latest.refetch} />
      <State loading={latest.isPending} error={!latest.data && latest.error} retry={latest.refetch} empty={latest.data?.data.length === 0 && 'Chưa có sản phẩm.'}>
        <div className="product-grid">
          {latest.data?.data.map(p => <ProductCard key={p.id} product={p} />)}
        </div>
      </State>
    </section>

    {auth.user && <PersonalRecommendations />}

    <section>
      <div className="section-heading">
        <div>
          <span className="section-eyebrow">ĐỐI TÁC CHÍNH HÃNG</span>
          <h2>Thương hiệu đồng hành</h2>
        </div>
      </div>
      <State loading={brands.isPending} error={brands.error} retry={brands.refetch} empty={brands.data?.data.length === 0 && 'Chưa có thương hiệu.'}>
        <div className="brand-list">
          {brands.data?.data.map(b => (
            <Link className="brand-card" key={b.id} to={`/products?brandId=${b.id}`}>
              {b.thumbnailUrl ? (
                <img src={b.thumbnailUrl} alt={b.name} loading="lazy" />
              ) : (
                <div className="brand-logo-fallback">{b.name.charAt(0)}</div>
              )}
              <strong>{b.name}</strong>
              <span className="brand-code">{b.code}</span>
            </Link>
          ))}
        </div>
      </State>
    </section>

    <section className="consultation-banner">
      <div className="consultation-content">
        <span className="consultation-badge">TƯ VẤN CHUYÊN SÂU</span>
        <h3>Chưa Biết Làn Da Cần Gì? Hãy Để Halora Hỗ Trợ</h3>
        <p>
          Khám phá chu trình chăm sóc da chuẩn khoa học và chọn dòng sản phẩm phù hợp nhất cho loại da của bạn từ hàng ngàn mỹ phẩm chính hãng.
        </p>
      </div>
      <div className="consultation-actions">
        <Link to="/products" className="button">Khám phá sản phẩm</Link>
        <Link to="/categories" className="button secondary">Xem loại sản phẩm</Link>
      </div>
    </section>
  </>;
}

export function Categories() {
  const [params, setParams] = useSearchParams();
  const page = Number(params.get('page')) || 1;
  const q = useQuery({ queryKey: ['categories', page], queryFn: () => api.categories.listPublic({ page, limit: 24 }) });
  return <><Title>Loại sản phẩm</Title><State loading={q.isPending} error={q.error} retry={q.refetch} empty={q.data?.data.length === 0 && 'Chưa có loại sản phẩm.'}><div className="category-grid">{q.data?.data.map(c => <Link className="category-card" key={c.id} to={`/products?categoryId=${c.id}`}><span>{c.code}</span><h2>{c.name}</h2>{c.description && <p>{c.description}</p>}<span>Khám phá →</span></Link>)}</div><Pager meta={q.data?.meta} onPage={p => setParams({ page: String(p) })} /></State></>;
}

export { Products } from './products';

export function ProductDetail() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const auth = useAuth();
  const [variantId, setVariantId] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [image, setImage] = useState<string | null>(null);
  const q = useQuery({ queryKey: ['product', id, quantity], queryFn: () => api.products.getPublic(id, Number.isInteger(quantity) && quantity > 0 && quantity <= 1000000 ? quantity : 1), placeholderData: previous => previous });
  const p = q.data;
  const variant = p?.variants.find(v => v.id === variantId) || (p?.variants.length === 1 ? p.variants[0] : undefined);
  const add = useMutation({ mutationFn: () => { if (!variant) throw new Error('Vui lòng chọn biến thể sản phẩm.'); return api.cart.addItem(variant.id, quantity); }, onSuccess: () => queryClient.invalidateQueries({ queryKey: ['cart'] }) });
  useEffect(() => { setVariantId(''); setQuantity(1); setImage(null); add.reset(); }, [id]);
  function submit(e: FormEvent) { e.preventDefault(); if (!auth.user) { navigate(`/login?next=${encodeURIComponent(`/products/${id}`)}`); return; } add.mutate(); }
  const images = p ? [...new Set([p.thumbnailUrl, ...p.images.map(i => i.url)].filter((url): url is string => !!url))] : [];
  return <State loading={q.isPending} error={q.error} retry={q.refetch}>{p && <><nav className="breadcrumbs"><Link to="/products">Sản phẩm</Link><span>/</span><Link to={`/products?categoryId=${p.categoryId}`}>{p.categoryName}</Link></nav><div className="product-detail"><div><div className="detail-image"><Photo url={image || images[0] || null} name={p.name} /></div>{images.length > 1 && <div className="gallery">{images.map((url, i) => <button key={url} className={image === url ? 'selected' : 'secondary'} aria-label={`Xem ảnh ${i + 1}`} onClick={() => setImage(url)}><img src={url} alt={`${p.name} — ảnh ${i + 1}`} /></button>)}</div>}</div><div className="detail-copy"><Link className="eyebrow" to={`/products?brandId=${p.brandId}`}>{p.brandName}</Link><h1>{p.name}</h1><p className="muted">{p.code} · {p.categoryName}</p><p className="detail-price">{variant ? quantity > 1 ? `${money(variant.lineTotal)} / ${quantity} sản phẩm` : money(variant.discountedPrice) : productPrice(p)}</p>{variant && BigInt(variant.productDiscountAmount) > 0n && <p className="discount"><del>{money(BigInt(variant.salePrice) * BigInt(Number.isInteger(quantity) && quantity > 0 ? quantity : 1))}</del> · Giảm {variant.discountPercent}% · {variant.promotionName}<br />Tổng {quantity} sản phẩm: {money(variant.lineTotal)} (giảm {money(variant.productDiscountAmount)})</p>}<form onSubmit={submit}><fieldset><legend>Chọn phiên bản</legend><div className="variant-list">{p.variants.map(v => <label className={`variant ${variant?.id === v.id ? 'selected' : ''}`} key={v.id}><input type="radio" name="variant" checked={variant?.id === v.id} onChange={() => { setVariantId(v.id); setQuantity(1); add.reset(); }} /><strong>{v.name}</strong><small>{v.sku}{v.color && ` · ${v.color}`}{v.volumeMl !== null && ` · ${v.volumeMl} ml`}{v.weightGrams !== null && ` · ${v.weightGrams} g`}</small><small>{v.availableQuantity > 0 ? `Có thể mua ${v.availableQuantity}` : 'Hết hàng'}</small></label>)}</div></fieldset>{p.variants.length === 0 && <p>Chưa có phiên bản đang bán.</p>}<label>Số lượng<input type="number" disabled={!variant || variant.availableQuantity < 1} min={1} max={variant?.availableQuantity || 1} step={1} value={quantity} onChange={e => setQuantity(Number(e.target.value))} required /></label>{variant && quantity > variant.availableQuantity && <p className="field-error" role="alert">{variant.availableQuantity > 0 ? `Chỉ có thể mua tối đa ${variant.availableQuantity} sản phẩm. Vui lòng giảm số lượng.` : 'Sản phẩm đã hết hàng.'}</p>}<ErrorNotice error={add.error} retry={q.refetch} />{add.isSuccess && <p className="notice success" role="status">Đã thêm sản phẩm vào giỏ. <Link to="/cart">Xem giỏ hàng →</Link></p>}<button disabled={add.isPending || q.isFetching || !variant || variant.availableQuantity < 1 || !Number.isInteger(quantity) || quantity < 1 || quantity > variant.availableQuantity}>{add.isPending ? 'Đang thêm…' : 'Thêm vào giỏ hàng'}</button></form><p className="muted">Tổng thanh toán và ưu đãi được xác nhận ở bước thanh toán.</p></div></div><section className="product-information">{([['Thông tin sản phẩm', p.description], ['Thành phần', p.ingredients], ['Công dụng', p.benefits]] as const).map(([title, text]) => text && <article key={title}><h2>{title}</h2><p className="pre-wrap">{text}</p></article>)}</section><RelatedProducts productId={p.id} /></>}</State>;
}
