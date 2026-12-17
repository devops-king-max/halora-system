import { useState, useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { usePublicProducts } from './catalog-memory';
import { ErrorNotice, money, Photo } from './ui';
import type { PublicProductSummary } from '@halora/api-client';

export function HeaderSearch() {
  const [keyword, setKeyword] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();

  const trimmed = keyword.trim();

  const { data, error, isPending, refetch } = usePublicProducts({ search: trimmed, limit: 5 });

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!trimmed) return;
    setIsOpen(false);
    navigate(`/products?search=${encodeURIComponent(trimmed)}`);
  };

  const results = data?.data || [];

  return (
    <div className="header-search-container" ref={containerRef}>
      <form onSubmit={handleSubmit} className="header-search-form" role="search">
        <input
          type="search"
          placeholder="Tìm sản phẩm, thương hiệu..."
          value={keyword}
          onChange={(e) => {
            setKeyword(e.target.value);
            setIsOpen(true);
          }}
          onFocus={() => {
            if (trimmed.length >= 2) setIsOpen(true);
          }}
          aria-label="Tìm kiếm sản phẩm"
          className="header-search-input"
        />
        <button type="submit" className="header-search-btn" aria-label="Tìm kiếm">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
        </button>
      </form>

      {isOpen && trimmed.length >= 2 && (
        <div className="search-dropdown" role="listbox">
          {data && error && <ErrorNotice cached error={error} retry={refetch} />}
          {isPending ? (
            <div className="search-dropdown-loading">Đang tìm kiếm…</div>
          ) : !data && error ? (
            <ErrorNotice error={error} retry={refetch} />
          ) : results.length > 0 ? (
            <>
              <div className="search-dropdown-header">GỢI Ý SẢN PHẨM</div>
              <ul className="search-dropdown-list">
                {results.map((p: PublicProductSummary) => (
                  <li key={p.id}>
                    <Link
                      to={`/products/${p.id}`}
                      className="search-dropdown-item"
                      onClick={() => setIsOpen(false)}
                    >
                      <div className="search-item-thumb">
                        <Photo url={p.thumbnailUrl} name={p.name} />
                      </div>
                      <div className="search-item-info">
                        <div className="search-item-brand">{p.brandName}</div>
                        <div className="search-item-name">{p.name}</div>
                        <div className="search-item-price">
                          {p.priceFrom === null ? 'Chưa có giá' : money(p.priceFrom)}
                        </div>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
              <div className="search-dropdown-footer">
                <Link
                  to={`/products?search=${encodeURIComponent(trimmed)}`}
                  onClick={() => setIsOpen(false)}
                >
                  Xem tất cả kết quả ({data?.meta.total ?? results.length}) →
                </Link>
              </div>
            </>
          ) : (
            <div className="search-dropdown-empty">
              Không tìm thấy sản phẩm nào phù hợp với &quot;{trimmed}&quot;
            </div>
          )}
        </div>
      )}
    </div>
  );
}
