import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { api, queryClient } from './api';
import { useAuth } from './auth';
import { ErrorNotice, State, Title } from './ui';

const password = z.string().min(10, 'Mật khẩu cần ít nhất 10 ký tự.').max(128, 'Mật khẩu tối đa 128 ký tự.');
const phone = z.string().trim().min(10, 'Số điện thoại cần ít nhất 10 ký tự.').regex(/^[0-9+]+$/, 'Số điện thoại không hợp lệ.');
const safeNext = (value: string | null) => value?.startsWith('/') && !value.startsWith('//') && !value.includes('\\') && !value.startsWith('/login') && !value.startsWith('/register') ? value : '/account';

export function AuthPage({ mode }: { mode: 'login' | 'register' | 'forgot' | 'reset' }) {
  const auth = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [showPassword, setShowPassword] = useState(false);
  const nextParam = params.get('next');
  const nextTarget = safeNext(nextParam);

  const titles = {
    login: 'Đăng nhập tài khoản',
    register: 'Tạo tài khoản mới',
    forgot: 'Khôi phục mật khẩu',
    reset: 'Đặt lại mật khẩu'
  };

  const subtitles = {
    login: 'Chào mừng bạn quay lại với thế giới chăm sóc sắc đẹp cùng Halora.',
    register: 'Gia nhập Halora Club để tích lũy điểm thưởng và nhận ưu đãi độc quyền.',
    forgot: 'Nhập địa chỉ email của bạn, chúng tôi sẽ gửi liên kết khôi phục ngay lập tức.',
    reset: 'Vui lòng thiết lập mật khẩu mới an toàn (tối thiểu 10 ký tự).'
  };

  const schema = z.object({
    identifier: mode === 'login' ? z.string().trim().min(1, 'Nhập tên đăng nhập hoặc email.') : z.string().optional(),
    fullName: mode === 'register' ? z.string().trim().min(2, 'Nhập họ và tên.') : z.string().optional(),
    username: mode === 'register' ? z.string().min(3, 'Tên đăng nhập cần ít nhất 3 ký tự.').max(64, 'Tên đăng nhập tối đa 64 ký tự.').regex(/^[a-zA-Z0-9_.-]+$/, 'Tên đăng nhập chỉ chứa chữ không dấu, số, dấu chấm, gạch dưới hoặc gạch ngang.') : z.string().optional(),
    phone: mode === 'register' ? phone : z.string().optional(),
    email: mode === 'register' || mode === 'forgot' ? z.string().trim().email('Email không hợp lệ.') : z.string().optional(),
    password: mode === 'login' ? z.string().min(1, 'Nhập mật khẩu.') : mode === 'forgot' ? z.string().optional() : password,
  });

  type Values = z.infer<typeof schema>;
  const { register, handleSubmit, formState: { errors } } = useForm<Values>({ resolver: zodResolver(schema) });

  const submit = useMutation({
    mutationFn: async (v: Values) => {
      if (mode === 'login') {
        await auth.login(v.identifier!, v.password!);
        navigate(nextTarget, { replace: true });
      }
      if (mode === 'register') {
        await api.auth.customerRegister({
          fullName: v.fullName!,
          username: v.username!,
          email: v.email!,
          phone: v.phone!,
          password: v.password!
        });
        await auth.login(v.username!, v.password!);
        navigate(nextTarget, { replace: true });
      }
      if (mode === 'forgot') return (await api.auth.customerForgotPassword(v.email!)).message;
      if (mode === 'reset') {
        if (!params.get('token')) throw new Error('Liên kết thiếu mã đặt lại mật khẩu. Vui lòng yêu cầu email mới.');
        const r = await api.auth.customerResetPassword(params.get('token')!, v.password!);
        auth.invalidate();
        return r.message;
      }
    }
  });

  return (
    <div className="auth-page-wrapper">
      <div className="auth-card-container">
        {/* Left Column: Luxury Beauty Showcase */}
        <div className="auth-showcase-visual">
          <div className="auth-visual-ambient-blob auth-blob-1" />
          <div className="auth-visual-ambient-blob auth-blob-2" />
          
          <div className="auth-visual-content">
            <div className="auth-visual-badge">
              <span className="auth-sparkle">✦</span> HALORA BEAUTY CLUB
            </div>
            
            <h1 className="auth-visual-title">
              Vẻ đẹp bắt đầu từ làn da của bạn.
            </h1>
            
            <p className="auth-visual-desc">
              Khám phá thế giới mỹ phẩm dưỡng da và trang điểm cao cấp. Trải nghiệm làm đẹp khoa học, thuần khiết và thấu hiểu từng nhu cầu làn da.
            </p>

            <div className="auth-perks-list">
              <div className="auth-perk-item">
                <span className="auth-perk-icon">🌸</span>
                <div>
                  <strong>100% Mỹ phẩm chính hãng</strong>
                  <p>Cam kết chất lượng chuẩn mực từ các viện nghiên cứu hàng đầu.</p>
                </div>
              </div>
              <div className="auth-perk-item">
                <span className="auth-perk-icon">💎</span>
                <div>
                  <strong>Đặc quyền thành viên</strong>
                  <p>Tích lũy điểm thưởng đổi voucher giảm giá trên mỗi đơn mua.</p>
                </div>
              </div>
              <div className="auth-perk-item">
                <span className="auth-perk-icon">✨</span>
                <div>
                  <strong>Quà tặng & Ưu đãi sớm</strong>
                  <p>Nhận thông báo mở bán các bộ sưu tập giới hạn trước mọi người.</p>
                </div>
              </div>
            </div>

            <div className="auth-visual-footer">
              <span>Halora Cosmetics · Chăm sóc vẻ đẹp Việt</span>
            </div>
          </div>
        </div>

        {/* Right Column: Polished Authentication Form */}
        <div className="auth-showcase-form">
          {/* Mode Switch Tabs for Login / Register */}
          {(mode === 'login' || mode === 'register') && (
            <div className="auth-tabs" role="tablist">
              <Link
                to={`/login${nextParam ? `?next=${encodeURIComponent(nextTarget)}` : ''}`}
                className={`auth-tab ${mode === 'login' ? 'active' : ''}`}
                role="tab"
                aria-selected={mode === 'login'}
              >
                Đăng nhập
              </Link>
              <Link
                to={`/register${nextParam ? `?next=${encodeURIComponent(nextTarget)}` : ''}`}
                className={`auth-tab ${mode === 'register' ? 'active' : ''}`}
                role="tab"
                aria-selected={mode === 'register'}
              >
                Tạo tài khoản
              </Link>
            </div>
          )}

          <div className="auth-header">
            <h2>{titles[mode]}</h2>
            <p className="auth-subtitle">{subtitles[mode]}</p>
          </div>

          {submit.isSuccess && (mode === 'forgot' || mode === 'reset') ? (
            <div className="notice success auth-notice" role="status">
              <p>{submit.data}</p>
              <Link to="/login" className="button auth-submit-btn" style={{ marginTop: 16 }}>
                Về trang đăng nhập →
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit(v => submit.mutate(v))} noValidate className="auth-form-body">
              {mode === 'register' && (
                <>
                  <div className="auth-field-group">
                    <label htmlFor="reg-fullname">Họ và tên</label>
                    <div className="auth-input-wrapper">
                      <span className="auth-input-icon">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
                      </span>
                      <input id="reg-fullname" {...register('fullName')} type="text" placeholder="Nguyễn Văn A" autoComplete="name" aria-invalid={!!errors.fullName} />
                    </div>
                    {errors.fullName && <span className="field-error">{errors.fullName.message}</span>}
                  </div>

                  <div className="auth-field-group">
                    <label htmlFor="reg-username">Tên đăng nhập</label>
                    <div className="auth-input-wrapper">
                      <span className="auth-input-icon">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>
                      </span>
                      <input id="reg-username" {...register('username')} type="text" placeholder="nguyena" autoComplete="username" aria-invalid={!!errors.username} />
                    </div>
                    {errors.username && <span className="field-error">{errors.username.message}</span>}
                  </div>

                  <div className="auth-field-group">
                    <label htmlFor="reg-phone">Số điện thoại</label>
                    <div className="auth-input-wrapper">
                      <span className="auth-input-icon">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>
                      </span>
                      <input id="reg-phone" {...register('phone')} type="tel" placeholder="0912345678" autoComplete="tel" aria-invalid={!!errors.phone} />
                    </div>
                    {errors.phone && <span className="field-error">{errors.phone.message}</span>}
                  </div>
                </>
              )}

              {mode === 'login' && (
                <div className="auth-field-group">
                  <label htmlFor="login-identifier">Tên đăng nhập hoặc email</label>
                  <div className="auth-input-wrapper">
                    <span className="auth-input-icon">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
                    </span>
                    <input id="login-identifier" {...register('identifier')} type="text" placeholder="Nhập tên đăng nhập hoặc email" autoComplete="username" aria-invalid={!!errors.identifier} />
                  </div>
                  {errors.identifier && <span className="field-error">{errors.identifier.message}</span>}
                </div>
              )}

              {(mode === 'register' || mode === 'forgot') && (
                <div className="auth-field-group">
                  <label htmlFor="auth-email">Địa chỉ Email</label>
                  <div className="auth-input-wrapper">
                    <span className="auth-input-icon">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/></svg>
                    </span>
                    <input id="auth-email" {...register('email')} type="email" placeholder="email@example.com" autoComplete="email" aria-invalid={!!errors.email} />
                  </div>
                  {errors.email && <span className="field-error">{errors.email.message}</span>}
                </div>
              )}

              {mode !== 'forgot' && (
                <div className="auth-field-group">
                  <div className="auth-field-header">
                    <label htmlFor="auth-password">{mode === 'reset' ? 'Mật khẩu mới' : 'Mật khẩu'}</label>
                    {mode === 'login' && (
                      <Link to="/forgot-password" className="auth-forgot-link">
                        Quên mật khẩu?
                      </Link>
                    )}
                  </div>
                  <div className="auth-input-wrapper">
                    <span className="auth-input-icon">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
                    </span>
                    <input
                      id="auth-password"
                      {...register('password')}
                      type={showPassword ? 'text' : 'password'}
                      placeholder="••••••••"
                      autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                      aria-invalid={!!errors.password}
                    />
                    <button
                      type="button"
                      className="auth-password-toggle"
                      onClick={() => setShowPassword(!showPassword)}
                      title={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                      aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                    >
                      {showPassword ? (
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>
                      ) : (
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                      )}
                    </button>
                  </div>
                  {errors.password && <span className="field-error">{errors.password.message}</span>}
                </div>
              )}

              <ErrorNotice error={submit.error} />

              <button type="submit" className="button auth-submit-btn" disabled={submit.isPending}>
                {submit.isPending ? 'Đang xác thực…' : mode === 'login' ? 'Đăng nhập vào Halora' : mode === 'register' ? 'Đăng ký tài khoản' : mode === 'forgot' ? 'Gửi liên kết khôi phục' : 'Cập nhật mật khẩu mới'}
              </button>
            </form>
          )}

          {/* Bottom Navigation Links */}
          <div className="auth-footer-links">
            {mode === 'login' && (
              <p>
                Chưa có tài khoản?{' '}
                <Link to={`/register${nextParam ? `?next=${encodeURIComponent(nextTarget)}` : ''}`} className="auth-action-link">
                  Đăng ký thành viên
                </Link>
              </p>
            )}
            {mode !== 'login' && (
              <p>
                Đã có tài khoản?{' '}
                <Link to={`/login${nextParam ? `?next=${encodeURIComponent(nextTarget)}` : ''}`} className="auth-action-link">
                  Đăng nhập ngay
                </Link>
              </p>
            )}

            <div className="auth-security-notice">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
              <span>Thông tin tài khoản được bảo mật 100% theo tiêu chuẩn Halora.</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function Account() {
  const auth = useAuth();
  const navigate = useNavigate();
  const q = useQuery({ queryKey: ['my-profile'], queryFn: () => api.customerPortal.getProfile() });
  const logout = useMutation({ mutationFn: auth.logout, onSuccess: () => navigate('/login', { replace: true }) });

  return (
    <div className="account-page-container">
      <Title>Tài khoản của tôi</Title>
      <State loading={q.isPending} error={q.error} retry={q.refetch}>
        {q.data && (
          <div className="account-overview-card">
            <div className="account-avatar-wrap">
              <span className="avatar-circle" aria-hidden="true">{q.data.fullName.charAt(0)}</span>
            </div>
            <div className="account-info-wrap">
              <div className="account-name-badge-row">
                <h2>{q.data.fullName}</h2>
                <span className="member-badge">✦ THÀNH VIÊN HALORA</span>
              </div>
              <p className="account-email">{q.data.email}</p>
              <div className="account-meta-pills">
                <span className="account-code-pill">Mã KH: {q.data.code}</span>
                <span className="account-phone-pill">SĐT: {q.data.phone}</span>
              </div>
            </div>
          </div>
        )}
      </State>

      <div className="account-menu-grid">
        <Link className="account-nav-card" to="/orders">
          <div className="account-nav-icon">📦</div>
          <div className="account-nav-content">
            <h3>Đơn hàng của tôi <span className="arrow-icon">→</span></h3>
            <p>Theo dõi tiến trình vận chuyển & lịch sử mua sắm</p>
          </div>
        </Link>
        <Link className="account-nav-card" to="/account/addresses">
          <div className="account-nav-icon">📍</div>
          <div className="account-nav-content">
            <h3>Sổ địa chỉ <span className="arrow-icon">→</span></h3>
            <p>Quản lý địa chỉ giao hàng và địa chỉ mặc định</p>
          </div>
        </Link>
        <Link className="account-nav-card" to="/account/profile">
          <div className="account-nav-icon">👤</div>
          <div className="account-nav-content">
            <h3>Thông tin cá nhân <span className="arrow-icon">→</span></h3>
            <p>Cập nhật họ tên, email và số điện thoại liên hệ</p>
          </div>
        </Link>
        <Link className="account-nav-card" to="/account/change-password">
          <div className="account-nav-icon">🔒</div>
          <div className="account-nav-content">
            <h3>Đổi mật khẩu <span className="arrow-icon">→</span></h3>
            <p>Bảo mật tài khoản và cập nhật mật khẩu mới</p>
          </div>
        </Link>
      </div>

      <div className="account-logout-section">
        <ErrorNotice error={logout.error} />
        <button className="account-logout-btn" disabled={logout.isPending} onClick={() => logout.mutate()}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path>
            <polyline points="16 17 21 12 16 7"></polyline>
            <line x1="21" y1="12" x2="9" y2="12"></line>
          </svg>
          {logout.isPending ? 'Đang đăng xuất…' : 'Đăng xuất tài khoản'}
        </button>
      </div>
    </div>
  );
}

const profileSchema = z.object({ fullName: z.string().trim().min(2, 'Nhập họ và tên.'), email: z.string().trim().email('Email không hợp lệ.'), phone });
export function Profile() {
  const auth = useAuth(); const q = useQuery({ queryKey: ['account-profile'], queryFn: () => api.auth.getProfile() });
  const form = useForm<z.infer<typeof profileSchema>>({ resolver: zodResolver(profileSchema) });
  useEffect(() => { if (q.data) form.reset(q.data); }, [q.data]);
  const save = useMutation({ mutationFn: (v: z.infer<typeof profileSchema>) => api.auth.updateProfile({ ...v, version: q.data!.version }), onSuccess: async profile => { queryClient.setQueryData(['account-profile'], profile); await queryClient.invalidateQueries({ queryKey: ['my-profile'] }); await auth.refreshProfile(); } });
  return <><Title>Thông tin cá nhân</Title><State loading={q.isPending} error={q.error} retry={q.refetch}><form className="panel form-panel" onSubmit={form.handleSubmit(v => save.mutate(v))} noValidate><p className="muted">Tên đăng nhập: {q.data?.username}</p>{(['fullName', 'email', 'phone'] as const).map((key, i) => <label key={key}>{['Họ và tên', 'Email', 'Số điện thoại'][i]}<input {...form.register(key)} type={key === 'email' ? 'email' : key === 'phone' ? 'tel' : 'text'} onInput={() => save.reset()} />{form.formState.errors[key] && <span className="field-error">{form.formState.errors[key]?.message}</span>}</label>)}<ErrorNotice error={save.error} retry={q.refetch} />{save.isSuccess && <p role="status" className="notice success">Đã cập nhật thông tin cá nhân.</p>}<button disabled={save.isPending}>Lưu thay đổi</button></form></State></>;
}

const changeSchema = z.object({ currentPassword: z.string().min(1, 'Nhập mật khẩu hiện tại.'), newPassword: password, confirm: z.string() }).refine(v => v.newPassword === v.confirm, { path: ['confirm'], message: 'Mật khẩu xác nhận không khớp.' });
export function ChangePassword() {
  const auth = useAuth(); const form = useForm<z.infer<typeof changeSchema>>({ resolver: zodResolver(changeSchema) });
  const save = useMutation({ mutationFn: async (v: z.infer<typeof changeSchema>) => { const r = await api.auth.changePassword(v.currentPassword, v.newPassword); auth.invalidate(); return r; } });
  return <><Title>Đổi mật khẩu</Title><form className="panel form-panel" onSubmit={form.handleSubmit(v => save.mutate(v))} noValidate>{(['currentPassword', 'newPassword', 'confirm'] as const).map((key, i) => <label key={key}>{['Mật khẩu hiện tại', 'Mật khẩu mới', 'Xác nhận mật khẩu mới'][i]}<input {...form.register(key)} type="password" autoComplete={i === 0 ? 'current-password' : 'new-password'} />{form.formState.errors[key] && <span className="field-error">{form.formState.errors[key]?.message}</span>}</label>)}<ErrorNotice error={save.error} /><button disabled={save.isPending}>Lưu mật khẩu mới</button></form></>;
}

export function Addresses() {
  const q = useQuery({ queryKey: ['addresses'], queryFn: () => api.customerPortal.listAddresses() });
  const action = useMutation({ mutationFn: async ({ id, remove }: { id: string; remove?: boolean }) => { const address = q.data!.find(a => a.id === id)!; if (remove) await api.customerPortal.deleteAddress(id); else await api.customerPortal.updateAddress(id, { ...address, isDefault: true }); }, onSuccess: () => queryClient.invalidateQueries({ queryKey: ['addresses'] }) });
  return <><Title>Sổ địa chỉ nhận hàng</Title><Link className="button" to="/account/addresses/new">Thêm địa chỉ</Link><ErrorNotice error={action.error} retry={q.refetch} /><State loading={q.isPending} error={q.error} retry={q.refetch} empty={q.data?.length === 0 && 'Bạn chưa có địa chỉ nhận hàng.'}><div className="address-grid">{q.data?.map(a => <article key={a.id} className="panel"><h2>{a.recipientName} {a.isDefault && <span className="badge">Mặc định</span>}</h2><p>{a.recipientPhone}</p><p>{a.addressLine}, {a.wardName}, {a.provinceName}</p><div className="actions"><Link to={`/account/addresses/${a.id}`}>Chỉnh sửa</Link>{!a.isDefault && <button className="text-button" disabled={action.isPending} onClick={() => action.mutate({ id: a.id })}>Đặt mặc định</button>}<button className="text-button danger" disabled={action.isPending} onClick={() => { if (window.confirm('Xóa địa chỉ nhận hàng này?')) action.mutate({ id: a.id, remove: true }); }}>Xóa</button></div></article>)}</div></State></>;
}

const addressSchema = z.object({ recipientName: z.string().trim().min(2, 'Nhập tên người nhận.'), recipientPhone: phone, addressLine: z.string().trim().min(3, 'Nhập số nhà, tên đường.'), provinceName: z.string().trim().min(1, 'Nhập tỉnh/thành phố.'), wardName: z.string().trim().min(1, 'Nhập phường/xã.'), isDefault: z.boolean() });
export function AddressForm() {
  const { id } = useParams(); const editing = !!id; const navigate = useNavigate(); const [params] = useSearchParams();
  const q = useQuery({ queryKey: ['addresses'], queryFn: () => api.customerPortal.listAddresses(), enabled: editing });
  const address = q.data?.find(a => a.id === id);
  const form = useForm<z.infer<typeof addressSchema>>({ resolver: zodResolver(addressSchema), defaultValues: { recipientName: '', recipientPhone: '', addressLine: '', provinceName: '', wardName: '', isDefault: false } });
  useEffect(() => { if (address) form.reset(address); }, [address]);
  const save = useMutation({ mutationFn: (v: z.infer<typeof addressSchema>) => editing ? api.customerPortal.updateAddress(id!, { ...v, version: address!.version }) : api.customerPortal.createAddress(v), onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ['addresses'] }); navigate(params.get('returnTo') === 'checkout' ? '/checkout' : '/account/addresses'); } });
  return <><Title>{editing ? 'Chỉnh sửa địa chỉ' : 'Thêm địa chỉ nhận hàng'}</Title><State loading={editing && q.isPending} error={q.error} retry={q.refetch} empty={editing && q.isSuccess && !address && 'Không tìm thấy địa chỉ của bạn.'}><form className="panel form-panel" onSubmit={form.handleSubmit(v => save.mutate(v))} noValidate>{(['recipientName', 'recipientPhone', 'addressLine', 'provinceName', 'wardName'] as const).map((key, i) => <label key={key}>{['Tên người nhận', 'Số điện thoại', 'Số nhà, tên đường', 'Tỉnh/Thành phố', 'Phường/Xã'][i]}<input {...form.register(key)} type={key === 'recipientPhone' ? 'tel' : 'text'} />{form.formState.errors[key] && <span className="field-error">{form.formState.errors[key]?.message}</span>}</label>)}<label className="check"><input {...form.register('isDefault')} type="checkbox" />Đặt làm địa chỉ mặc định</label><ErrorNotice error={save.error} retry={editing ? q.refetch : undefined} /><button disabled={save.isPending}>Lưu địa chỉ</button></form></State></>;
}
