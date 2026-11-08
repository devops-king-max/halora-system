import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from './api';
import type { PublicBanner } from '@halora/api-client';

export function BannerCarousel() {
  const { data: banners, isLoading } = useQuery({
    queryKey: ['public-banners'],
    queryFn: () => api.banners.listPublic({ limit: 10 }),
  });

  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);

  const activeBanners = (banners || []).filter((b: PublicBanner) => b.status === 'ACTIVE');
  const count = activeBanners.length;

  useEffect(() => {
    if (count <= 1 || isPaused) return;
    const interval = setInterval(() => {
      setCurrentIndex((prev) => (prev + 1) % count);
    }, 5000);
    return () => clearInterval(interval);
  }, [count, isPaused]);

  // Nếu không có banner nào trong database, hiển thị Hero Banner mặc định chuẩn editorial
  if (!isLoading && count === 0) {
    return (
      <section className="hero">
        <div className="hero-content">
          <span className="eyebrow">CHĂM SÓC SẮC ĐẸP CHUẨN MỰC</span>
          <h1>
            Chăm chút làn da.<br />
            <em>Yêu chiều bản thân.</em>
          </h1>
          <p>Khám phá mỹ phẩm chính hãng phù hợp với bạn tại Halora.</p>
          <div className="hero-actions">
            <Link className="button" to="/products">
              Khám phá sản phẩm <span aria-hidden="true">→</span>
            </Link>
            <Link className="button secondary" to="/categories">
              Xem loại sản phẩm
            </Link>
          </div>
        </div>
        <div className="hero-mark" aria-hidden="true">
          <span>h.</span>
          <small>
            HALORA<br />
            COSMETICS
          </small>
        </div>
      </section>
    );
  }

  if (count === 0) return null;

  const current = activeBanners[currentIndex];

  const handlePrev = (e: React.MouseEvent) => {
    e.preventDefault();
    setCurrentIndex((prev) => (prev - 1 + count) % count);
  };

  const handleNext = (e: React.MouseEvent) => {
    e.preventDefault();
    setCurrentIndex((prev) => (prev + 1) % count);
  };

  return (
    <div
      className="banner-slider"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      role="region"
      aria-label="Banner quảng bá"
    >
      <div className="banner-track">
        {activeBanners.map((banner: PublicBanner, idx: number) => {
          const isActive = idx === currentIndex;
          return (
            <div
              key={banner.id}
              className={`banner-slide ${isActive ? 'active' : ''}`}
              aria-hidden={!isActive}
            >
              <img
                src={banner.imageUrl}
                alt={banner.title}
                className="banner-image"
                loading={idx === 0 ? 'eager' : 'lazy'}
              />
              <div className="banner-overlay">
                <div className="banner-caption">
                  <span className="eyebrow">✨ HALORA EXCLUSIVE · BỘ SƯU TẬP 2026</span>
                  <h2 className="banner-title">
                    {banner.title.includes('mới') || banner.title.includes('Mới')
                      ? `${banner.title} — Đánh Thức Vẻ Đẹp Thuần Khiết`
                      : banner.title}
                  </h2>
                  <p className="banner-subtitle">
                    {banner.subtitle || 'Khám phá các dòng mỹ phẩm chính hãng cao cấp, dưỡng da chuyên sâu và trang điểm thời thượng tại Halora.'}
                  </p>
                  <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
                    <Link to={banner.linkUrl || '/products'} className="button banner-btn">
                      Khám phá ngay <span aria-hidden="true">→</span>
                    </Link>
                    <Link to="/categories" className="button banner-btn-secondary">
                      Xem loại sản phẩm
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {count > 1 && (
        <>
          <button
            type="button"
            className="slider-arrow prev"
            onClick={handlePrev}
            aria-label="Banner trước"
          >
            ‹
          </button>
          <button
            type="button"
            className="slider-arrow next"
            onClick={handleNext}
            aria-label="Banner tiếp theo"
          >
            ›
          </button>
          <div className="slider-dots" role="tablist" aria-label="Chọn banner">
            {activeBanners.map((_: PublicBanner, idx: number) => (
              <button
                key={idx}
                type="button"
                role="tab"
                aria-selected={idx === currentIndex}
                className={`slider-dot ${idx === currentIndex ? 'active' : ''}`}
                onClick={() => setCurrentIndex(idx)}
                aria-label={`Chuyển đến banner ${idx + 1}`}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

export function ValuePropositions() {
  return (
    <section className="value-props" aria-label="Cam kết thương hiệu">
      <div className="value-prop-card">
        <div className="prop-icon icon-rose">🛡️</div>
        <div className="prop-text">
          <strong>100% Chính Hãng</strong>
          <span>Nguồn gốc xuất xứ rõ ràng</span>
        </div>
      </div>
      <div className="value-prop-card">
        <div className="prop-icon icon-amber">⚡</div>
        <div className="prop-text">
          <strong>Giao Hỏa Tốc</strong>
          <span>Nội thành 2H · Toàn quốc 1-3 ngày</span>
        </div>
      </div>
      <div className="value-prop-card">
        <div className="prop-icon icon-green">🌿</div>
        <div className="prop-text">
          <strong>Đổi Trả 14 Ngày</strong>
          <span>An tâm đổi mới nếu kích ứng da</span>
        </div>
      </div>
      <div className="value-prop-card">
        <div className="prop-icon icon-purple">💬</div>
        <div className="prop-text">
          <strong>Tư Vấn Da Liễu</strong>
          <span>Dược sĩ hỗ trợ liệu trình 24/7</span>
        </div>
      </div>
    </section>
  );
}
