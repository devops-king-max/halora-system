import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ApiClientError, type AssistantChatMessage, type AssistantProduct, type RecommendationItem, type RecommendationReason } from '@halora/api-client';
import { api } from './api';
import { ErrorNotice, money, Photo, Title } from './ui';

const reasonLabels: Record<RecommendationReason, string> = {
  CO_PURCHASE: 'Thường được mua cùng',
  CATEGORY: 'Cùng loại sản phẩm',
  POPULAR: 'Được quan tâm nhiều',
};

function RecommendationCards({ items }: { items: RecommendationItem[] }) {
  return <div className="product-grid">{items.map(item => <Link key={item.id} className="product-card" to={`/products/${item.id}`}>
    <div className="product-photo-wrap"><Photo url={item.thumbnailUrl} name={item.name} /></div>
    <div className="product-copy"><span className="eyebrow">{reasonLabels[item.reason]}</span><h3>{item.name}</h3>
      <p className="muted">{item.code} · {item.categoryName}</p>
      <div className="product-card-footer"><strong>{item.discountedPriceFrom === null ? 'Chưa có giá bán' : money(item.discountedPriceFrom)}</strong></div></div>
  </Link>)}</div>;
}

// Hidden when the API succeeds with an empty list; an error shows a retry instead of silently vanishing.
function Rail({ title, query }: { title: string; query: { data?: RecommendationItem[]; error: unknown; isPending: boolean; refetch: () => unknown } }) {
  if (query.isPending) return null;
  if (query.error) return <section><h2>{title}</h2><ErrorNotice error={query.error} retry={query.refetch} /><button className="secondary" onClick={() => void query.refetch()}>Thử lại</button></section>;
  if (!query.data?.length) return null;
  return <section><div className="section-heading"><div><h2>{title}</h2></div></div><RecommendationCards items={query.data} /></section>;
}

export function PersonalRecommendations() {
  const q = useQuery({ queryKey: ['recommendations'], queryFn: () => api.customerPortal.getRecommendations(8) });
  return <Rail title="Gợi ý cho bạn" query={q} />;
}

export function RelatedProducts({ productId }: { productId: string }) {
  const q = useQuery({ queryKey: ['related', productId], queryFn: () => api.products.getRelated(productId, 8) });
  return <Rail title="Sản phẩm liên quan" query={q} />;
}

const MAX_MESSAGES = 20, MAX_CHARS = 2000;
interface Turn extends AssistantChatMessage { products?: AssistantProduct[] }

function chatError(error: unknown) {
  if (error instanceof ApiClientError) {
    if (error.status === 429) return 'Bạn gửi quá nhanh. Vui lòng đợi một lát rồi thử lại.';
    if (error.status === 503) return 'Trợ lý hiện chưa khả dụng. Vui lòng thử lại sau.';
    if (error.status === 504) return 'Trợ lý phản hồi quá lâu. Vui lòng thử lại.';
  }
  return error;
}

export function Assistant() {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState('');
  const chat = useMutation({
    mutationFn: (messages: AssistantChatMessage[]) => api.customerPortal.chatAssistant({ messages }),
    onSuccess: result => setTurns(prev => [...prev, { role: 'assistant', content: result.reply, products: result.products }]),
  });
  function send(event: FormEvent) {
    event.preventDefault();
    const content = text.trim();
    if (!content || chat.isPending) return;
    const next: Turn[] = [...turns, { role: 'user', content }];
    setTurns(next); setText('');
    chat.mutate(next.slice(-MAX_MESSAGES).map(({ role, content: body }) => ({ role, content: body })));
  }
  const err = chat.error ? chatError(chat.error) : null;
  return <><Title subtitle="Hỏi về sản phẩm, thành phần hoặc cách chọn phù hợp với bạn.">Trợ lý Halora</Title>
    <section className="panel" aria-label="Trò chuyện với trợ lý">
      <div role="log" aria-live="polite">
        {turns.length === 0 && <p className="muted">Hãy đặt câu hỏi đầu tiên, ví dụ: “Gợi ý kem dưỡng cho da khô dưới 300.000đ”.</p>}
        {turns.map((turn, index) => <div key={index} className={`chat-turn ${turn.role}`}>
          <strong>{turn.role === 'user' ? 'Bạn' : 'Trợ lý'}</strong><p style={{ whiteSpace: 'pre-wrap' }}>{turn.content}</p>
          {!!turn.products?.length && <div className="product-grid">{turn.products.map(product => <Link key={product.id} className="product-card" to={`/products/${product.id}`}>
            <div className="product-photo-wrap"><Photo url={product.thumbnailUrl} name={product.name} /></div>
            <div className="product-copy"><h3>{product.name}</h3><p className="muted">{product.code}</p>
              <div className="product-card-footer"><strong>{product.priceFrom === null ? 'Chưa có giá bán' : money(product.priceFrom)}</strong></div></div></Link>)}</div>}
        </div>)}
        {chat.isPending && <p className="muted" role="status">Trợ lý đang soạn câu trả lời…</p>}
      </div>
      <ErrorNotice error={typeof err === 'string' ? new Error(err) : err} />
      <form onSubmit={send}>
        <label>Câu hỏi của bạn<textarea value={text} maxLength={MAX_CHARS} rows={3} onChange={event => setText(event.target.value)} /></label>
        <button disabled={chat.isPending || !text.trim()}>Gửi</button>
        {turns.length > 0 && <button type="button" className="secondary" disabled={chat.isPending} onClick={() => { setTurns([]); chat.reset(); }}>Cuộc trò chuyện mới</button>}
      </form>
    </section></>;
}
