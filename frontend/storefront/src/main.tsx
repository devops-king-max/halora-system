import React, { useEffect, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, NavLink, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClientProvider, useQuery } from '@tanstack/react-query';
import { api, queryClient } from './api';
import { AuthProvider, useAuth } from './auth';
import { Home, Categories, Products, ProductDetail } from './catalog';
import { Account, AddressForm, Addresses, AuthPage, ChangePassword, Profile } from './account';
import { Cart, Checkout, OrderDetail, Orders } from './commerce';
import { ErrorNotice, Title } from './ui';
import './styles.css';

import { Assistant } from './ai';
import { usePublicCatalog } from './catalog-memory';
import { HeaderSearch } from './search';

class ErrorBoundary extends React.Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? <div className="state" role="alert"><h1>Không thể hiển thị trang</h1><p>Vui lòng tải lại. Nếu đang đặt hàng, kiểm tra lịch sử đơn trước khi tạo đơn mới.</p><button onClick={() => window.location.reload()}>Tải lại</button></div> : this.props.children; }
}
function Layout() {
  usePublicCatalog();
  const auth = useAuth(); const location = useLocation();
  const cart = useQuery({ queryKey: ['cart'], queryFn: () => api.cart.getCart(), enabled: !!auth.user });
  useEffect(() => { window.scrollTo({ top: 0 }); }, [location.pathname]);
  const isAuthPage = ['/login', '/register', '/forgot-password', '/reset-password'].includes(location.pathname);

  return <>
    <a className="skip-link" href="#main">Đến nội dung chính</a>
    {isAuthPage ? (
      <header className="auth-minimal-header">
        <div className="container auth-minimal-header-inner">
          <Link to="/" className="logo" aria-label="Halora — Trang chủ">halora<span>cosmetics</span></Link>
          <Link to="/" className="auth-minimal-back">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: 6 }}>
              <line x1="19" y1="12" x2="5" y2="12"></line>
              <polyline points="12 19 5 12 12 5"></polyline>
            </svg>
            Về trang chủ
          </Link>
        </div>
      </header>
    ) : (
      <>
        <div className="announcement">HALORA · CHĂM CHÚT VẺ ĐẸP MỖI NGÀY · GIAO HÀNG TOÀN QUỐC</div>
        <header className="site-header">
          <div className="header-inner">
            <Link to="/" className="logo" aria-label="Halora — Trang chủ">halora<span>cosmetics</span></Link>
            <nav aria-label="Điều hướng chính" className="header-nav">
              <NavLink to="/" end>Trang chủ</NavLink>
              <NavLink to="/products">Sản phẩm</NavLink>
              <NavLink to="/categories">Loại sản phẩm</NavLink>
              <NavLink to="/assistant">Trợ lý</NavLink>
            </nav>
            <HeaderSearch />
            <div className="header-actions">
              <NavLink to="/cart" className="header-cart" title="Giỏ hàng" aria-label={cart.data && !cart.error ? `Giỏ hàng (${cart.data.totalQuantity})` : 'Giỏ hàng'}>
                <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
                  <path d="M2 3h2l2.7 12.4A2 2 0 0 0 8.7 17h9.6a2 2 0 0 0 2-1.6L22 7H5" />
                  <circle cx="9" cy="21" r="1" />
                  <circle cx="19" cy="21" r="1" />
                </svg>
                {auth.user && cart.data && !cart.error && Number(cart.data.totalQuantity) > 0 && (
                  <span className="cart-count">{cart.data.totalQuantity}</span>
                )}
              </NavLink>
              <NavLink to={auth.user ? '/account' : '/login'} className="header-account-btn">
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                  <circle cx="12" cy="7" r="4" />
                </svg>
                <span>{auth.user ? auth.user.displayName : 'Đăng nhập'}</span>
              </NavLink>
            </div>
          </div>
        </header>
      </>
    )}
    <main id="main" className={`container${isAuthPage ? ' auth-main' : ''}`}><Outlet /></main>
    <footer className="site-footer">
      <div className="container footer-grid">
        <div className="footer-col brand-col">
          <Link className="logo" to="/">halora<span>cosmetics</span></Link>
          <p className="footer-desc">Nơi hội tụ tinh hoa mỹ phẩm chính hãng, chăm sóc làn da và đồng hành cùng vẻ đẹp tự nhiên của bạn mỗi ngày.</p>
        </div>
        <div className="footer-col">
          <h4>KHÁM PHÁ</h4>
          <nav aria-label="Liên kết khám phá">
            <Link to="/products">Tất cả sản phẩm</Link>
            <Link to="/categories">Loại sản phẩm</Link>
            <Link to="/products?isFeatured=true">Sản phẩm nổi bật</Link>
          </nav>
        </div>
        <div className="footer-col">
          <h4>TÀI KHOẢN</h4>
          <nav aria-label="Liên kết tài khoản">
            <Link to="/orders">Đơn hàng của tôi</Link>
            <Link to="/cart">Giỏ hàng</Link>
            <Link to="/account">Hồ sơ cá nhân</Link>
          </nav>
        </div>
      </div>
      <div className="footer-bottom">
        <div className="container footer-bottom-inner">
          <p>© {new Date().getFullYear()} Halora Cosmetics. Hệ thống bán mỹ phẩm chính hãng.</p>
        </div>
      </div>
    </footer>
  </>;
}
function Protected() {
  const auth = useAuth(); const location = useLocation();
  if (auth.loading) return <div className="state" role="status">Đang khôi phục phiên đăng nhập…</div>;
  if (auth.error) return <ErrorNotice error={auth.error} retry={auth.restore} />;
  return auth.user ? <Outlet /> : <Navigate replace to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} />;
}
function App() {
  return <Routes><Route element={<Layout />}><Route index element={<Home />} /><Route path="products" element={<Products />} /><Route path="products/:id" element={<ProductDetail />} /><Route path="categories" element={<Categories />} />
    <Route path="login" element={<AuthPage key="login" mode="login" />} /><Route path="register" element={<AuthPage key="register" mode="register" />} /><Route path="forgot-password" element={<AuthPage key="forgot" mode="forgot" />} /><Route path="reset-password" element={<AuthPage key="reset" mode="reset" />} />
    <Route element={<Protected />}><Route path="assistant" element={<Assistant />} /><Route path="cart" element={<Cart />} /><Route path="checkout" element={<Checkout />} /><Route path="orders" element={<Orders />} /><Route path="orders/:id" element={<OrderDetail />} /><Route path="account" element={<Account />} /><Route path="account/profile" element={<Profile />} /><Route path="account/change-password" element={<ChangePassword />} /><Route path="account/addresses" element={<Addresses />} /><Route path="account/addresses/new" element={<AddressForm />} /><Route path="account/addresses/:id" element={<AddressForm />} /></Route>
    <Route path="*" element={<><Title>Không tìm thấy trang</Title><Link to="/">Về trang chủ →</Link></>} /></Route></Routes>;
}
createRoot(document.getElementById('root')!).render(<ErrorBoundary><QueryClientProvider client={queryClient}><BrowserRouter><AuthProvider><App /></AuthProvider></BrowserRouter></QueryClientProvider></ErrorBoundary>);
