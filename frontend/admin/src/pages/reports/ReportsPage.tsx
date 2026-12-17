import React, { useRef, useState } from 'react';
import { Alert, Button, Card, DatePicker, InputNumber, Select, Space, Tabs, Tag, Typography, message } from 'antd';
import { FileExcelOutlined, FilePdfOutlined, FolderOpenOutlined, ReloadOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { normalizeReportQuery, reportSourceLabels, reportTitles, vietnamYear, type ReportGrain, type ReportMatrix, type ReportQuery, type ReportType } from '@halora/api-client';
import { apiClient } from '../../api';
import { ApiStateWrapper } from '../../components/common/ApiStateWrapper';
import { PermissionGuard } from '../../components/common/PermissionGuard';
import { formatDateTime } from '../../utils/format';
import { ReportMatrixTable } from './ReportMatrixTable';
import { ReportMatrixChart } from '../../components/reports/ReportMatrixChart';
import './ReportsPage.css';

interface Settings { grain: ReportGrain; source: 'INVOICE' | 'GOODS_RECEIPT'; year: number | null; fromYear: number | null; toYear: number | null; range: [dayjs.Dayjs | null, dayjs.Dayjs | null]; }
const reportTypes: ReportType[] = ['summary', 'employees', 'customers', 'products'];
const tabs = { summary: 'Tổng hợp', employees: 'Theo nhân viên', customers: 'Theo khách hàng', products: 'Theo sản phẩm' };
const displayDate = (date: string) => date.split('-').reverse().join('/');
function initialSettings(type: ReportType): Settings {
  const year = vietnamYear(), today = dayjs(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()));
  return { grain: type === 'employees' || type === 'customers' ? 'YEAR' : 'QUARTER', source: 'INVOICE', year, fromYear: year - 2, toYear: year, range: [today.startOf('month'), today] };
}

export const ReportsPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<ReportType>('summary');
  const [settings, setSettings] = useState<Record<ReportType, Settings>>(() => Object.fromEntries(reportTypes.map(type => [type, initialSettings(type)])) as Record<ReportType, Settings>);
  const [page, setPage] = useState(1), [limit, setLimit] = useState(20);
  const [snapshot, setSnapshot] = useState<{ report: ReportMatrix; filename: string }>();
  const [reading, setReading] = useState(false), [exporting, setExporting] = useState<'xlsx' | 'pdf'>();
  const input = useRef<HTMLInputElement>(null);
  const current = settings[activeTab];
  const change = (patch: Partial<Settings>) => { setSettings(previous => ({ ...previous, [activeTab]: { ...previous[activeTab], ...patch } })); setPage(1); };
  let query: ReportQuery = {}, validation: string | undefined;
  try {
    query = { grain: current.grain, ...(activeTab === 'employees' || activeTab === 'products' ? { source: current.source } : {}) };
    if (current.grain === 'RANGE') { if (!current.range[0] || !current.range[1]) throw new Error('Chọn đủ từ ngày và đến ngày.'); query.from = current.range[0].format('YYYY-MM-DD'); query.to = current.range[1].format('YYYY-MM-DD'); }
    else if (current.grain === 'YEAR') { if (current.fromYear === null || current.toYear === null) throw new Error('Chọn đủ từ năm và đến năm.'); query.fromYear = current.fromYear; query.toYear = current.toYear; }
    else { if (current.year === null) throw new Error('Chọn năm báo cáo.'); query.year = current.year; }
    normalizeReportQuery(activeTab, query);
    if (activeTab !== 'summary') { query.page = page; query.limit = limit; }
  } catch (error) { validation = error instanceof Error ? error.message : 'Bộ lọc chưa hợp lệ.'; }
  const result = useQuery({ queryKey: ['admin', 'reports', activeTab, query], queryFn: () => apiClient.reports.get(activeTab, query), enabled: !snapshot && !validation, networkMode: 'always' });
  const report = snapshot?.report ?? result.data;
  const exportReport = async (format: 'xlsx' | 'pdf') => {
    if (snapshot || validation || !result.data || result.isError) return;
    setExporting(format);
    try {
      const blob = await apiClient.reports.export(activeTab, format, query), url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = `halora-${activeTab}-${report?.from}-${report?.to}.${format}`; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
      message.success(`Đã xuất báo cáo ${format === 'pdf' ? 'PDF' : 'Excel'}.`);
    } catch (error) { message.error(error instanceof Error ? error.message : 'Không xuất được báo cáo.'); }
    finally { setExporting(undefined); }
  };
  const readExcel = async (file?: File) => {
    if (!file) return;
    if (!/\.xlsx$/i.test(file.name) || file.size > 10 * 1024 * 1024) { message.error('Chọn file .xlsx báo cáo Halora, tối đa 10 MB.'); return; }
    setReading(true);
    try { const report = await apiClient.reports.readExcel(file); setSnapshot({ report, filename: file.name }); setPage(1); message.success('Đã mở báo cáo từ Excel.'); }
    catch (error) { message.error(error instanceof Error ? error.message : 'Không đọc được báo cáo Excel.'); }
    finally { setReading(false); }
  };
  return <div className="reports-page">
    <header className="reports-heading">
      <div><Typography.Title level={4}>Báo cáo & Thống kê</Typography.Title><Typography.Text type="secondary">Tổng hợp từ hóa đơn và phiếu nhập đã ghi nhận, theo giờ Việt Nam</Typography.Text></div>
      <Space wrap>
        <PermissionGuard permission="reports.read"><Button aria-label="Đọc Excel" icon={<FolderOpenOutlined />} loading={reading} onClick={() => input.current?.click()}>Đọc Excel</Button></PermissionGuard>
        <PermissionGuard permission="reports.export">
          <Button aria-label="Xuất Excel" icon={<FileExcelOutlined />} loading={exporting === 'xlsx'} disabled={!!snapshot || !!validation || !report || result.isError} onClick={() => exportReport('xlsx')}>Xuất Excel</Button>
          <Button aria-label="Xuất PDF" icon={<FilePdfOutlined />} loading={exporting === 'pdf'} disabled={!!snapshot || !!validation || !report || result.isError} onClick={() => exportReport('pdf')}>Xuất PDF</Button>
        </PermissionGuard>
        {!snapshot && <Button aria-label="Làm mới báo cáo" icon={<ReloadOutlined spin={result.isFetching} />} disabled={!!validation} onClick={() => result.refetch()}>Làm mới</Button>}
      </Space>
      <input ref={input} className="reports-file-input" type="file" accept=".xlsx" aria-label="File báo cáo Excel" onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; void readExcel(file); }} />
    </header>
    {snapshot && <Alert className="reports-snapshot" type="info" showIcon message={`Báo cáo từ Excel: ${snapshot.filename}`} description="Đây là bản chụp từ file, không thay đổi dữ liệu hệ thống. Quay lại dữ liệu hệ thống để tính và xuất báo cáo mới." action={<Button onClick={() => { setSnapshot(undefined); setPage(1); }}>Quay lại dữ liệu hệ thống</Button>} />}
    <Tabs activeKey={snapshot?.report.type ?? activeTab} onChange={key => { setActiveTab(key as ReportType); setPage(1); }} items={reportTypes.map(type => ({ key: type, label: tabs[type], disabled: !!snapshot && snapshot.report.type !== type }))} />
    {!snapshot && <Card size="small" className="reports-filters">
      <Space wrap size="middle">
        {(activeTab === 'employees' || activeTab === 'products') && <label>Nguồn chứng từ<Select aria-label="Nguồn chứng từ" value={current.source} onChange={source => change({ source })} options={[{ value: 'INVOICE', label: 'Hóa đơn bán hàng' }, { value: 'GOODS_RECEIPT', label: 'Phiếu nhập hàng' }]} /></label>}
        {(activeTab === 'summary' || activeTab === 'products') && <label>Xem theo<Select aria-label="Cách chia kỳ" value={current.grain} onChange={grain => change({ grain })} options={(activeTab === 'summary' ? [{ value: 'RANGE', label: 'Khoảng ngày' }, { value: 'MONTH', label: 'Tháng' }, { value: 'QUARTER', label: 'Quý' }, { value: 'YEAR', label: 'Năm / nhiều năm' }] : [{ value: 'QUARTER', label: 'Quý' }, { value: 'YEAR', label: 'Năm / nhiều năm' }])} /></label>}
        {current.grain === 'RANGE' ? <label>Khoảng ngày<DatePicker.RangePicker aria-label="Khoảng ngày báo cáo" format="DD/MM/YYYY" value={current.range} onChange={dates => change({ range: dates ? [dates[0], dates[1]] : [null, null] })} /></label> : current.grain === 'YEAR' ? <>
          <label>Từ năm<InputNumber aria-label="Từ năm" min={1} max={9999} precision={0} value={current.fromYear} onChange={fromYear => change({ fromYear })} /></label>
          <label>Đến năm<InputNumber aria-label="Đến năm" min={1} max={9999} precision={0} value={current.toYear} onChange={toYear => change({ toYear })} /></label>
        </> : <label>Năm<InputNumber aria-label="Năm báo cáo" min={1} max={9999} precision={0} value={current.year} onChange={year => change({ year })} /></label>}
      </Space>
    </Card>}
    {!snapshot && validation ? <Alert type="warning" showIcon message={validation} /> : <ApiStateWrapper isLoading={!snapshot && result.isLoading} isError={!snapshot && result.isError} error={result.error} onRetry={() => result.refetch()}>
      {report && <>
        <div className="reports-caption"><Typography.Title level={5}>{reportTitles[report.type]}</Typography.Title><Space wrap><Tag color="magenta">{reportSourceLabels[report.source]}</Tag><Typography.Text>{displayDate(report.from)} - {displayDate(report.to)}</Typography.Text><Typography.Text type="secondary">Đơn vị: VND · {snapshot ? 'Xuất lúc' : 'Tính lúc'} {formatDateTime(report.generatedAt)}</Typography.Text></Space></div>
        <ReportMatrixChart report={report} />
        <ReportMatrixTable report={report} page={snapshot ? page : report.meta.page} limit={snapshot ? limit : report.meta.limit} local={!!snapshot} onPageChange={(next, size) => { setPage(next); setLimit(size); }} />
      </>}
    </ApiStateWrapper>}
  </div>;
};
