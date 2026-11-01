import { AdvancedSearch, useAdvancedSearch } from "../../components/common/AdvancedSearch";
import React, { useEffect, useRef, useState } from "react";
import {
  Typography,
  Table,
  Button,
  Select,
  Space,
  Card,
  DatePicker,
  Empty,
} from "antd";
import {
  ArrowLeftOutlined,
  ReloadOutlined,
} from "@ant-design/icons";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "../../api";
import { ApiStateWrapper } from "../../components/common/ApiStateWrapper";
import { StatusBadge } from "../../components/common/StatusBadge";
import { formatVnd, formatDateTime } from "../../utils/format";
import type { Invoice, DocumentStatus } from "@halora/api-client";
import dayjs from "dayjs";
import { InvoiceDetailContent } from "./InvoiceDetailPage";
import "./InvoicesPage.css";

const { Title, Text } = Typography;
const { RangePicker } = DatePicker;

export const InvoicesPage: React.FC = () => {
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string | null>(null);
  const detailPanelRef = useRef<HTMLElement>(null);

  useEffect(() => {
    detailPanelRef.current?.scrollTo({ top: 0 });
  }, [selectedInvoiceId]);

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const advanced = useAdvancedSearch('invoices', () => { setPage(1); setSelectedInvoiceId(null); });
  const [statusFilter, setStatusFilter] = useState<DocumentStatus | undefined>(undefined);
  const [dateRange, setDateRange] = useState<[dayjs.Dayjs | null, dayjs.Dayjs | null]>([null, null]);

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: [
      "admin",
      "invoices",
      advanced.applied, page,
      limit,
      statusFilter,
      dateRange[0]?.toISOString(),
      dateRange[1]?.toISOString(),
    ],
    queryFn: () =>
      apiClient.invoices.listAdmin({
        advancedFilter: advanced.applied,
        page,
        limit,
        status: statusFilter,
        from: dateRange[0]?.toISOString(),
        to: dateRange[1]?.toISOString(),
        sortBy: "invoiceCode",
        sortOrder: "asc",
      }),
  });

  const columns = [
    {
      title: "Mã hóa đơn",
      dataIndex: "invoiceCode",
      key: "invoiceCode",
      render: (code: string, record: Invoice) => (
        <div className="invoice-list-cell">
          <Text strong className="invoice-list-code"><code>{code}</code></Text>
          <Text type="secondary">Đơn <code>{record.orderCode}</code></Text>
        </div>
      ),
    },
    {
      title: "Tiền hàng / Trạng thái",
      dataIndex: "totalAmount",
      key: "totalAmount",
      render: (total: string, record: Invoice) => (
        <div className="invoice-list-cell">
          <Text strong className="invoice-list-amount">{formatVnd(total)}</Text>
          <StatusBadge type="document" status={record.status} />
        </div>
      ),
    },
    {
      title: "Người lập / Phát hành",
      dataIndex: "employeeName",
      key: "employeeName",
      render: (name: string, record: Invoice) => (
        <div className="invoice-list-cell">
          <Text>{name}</Text>
          <Text type="secondary">{record.issuedAt ? formatDateTime(record.issuedAt) : "Chưa phát hành"}</Text>
        </div>
      ),
    },
  ];

  return (
    <div className="invoices-page">
      <div style={{ marginBottom: 20 }}>
        <Title level={4} style={{ margin: 0 }}>
          Quản lý hóa đơn bán lẻ
        </Title>
        <Text type="secondary">Danh sách hóa đơn được lập từ các đơn hàng hoàn tất</Text>
      </div>

      <Card size="small" style={{ marginBottom: 16 }}>
        <Space wrap>
          <Select
            placeholder="Trạng thái hóa đơn"
            value={statusFilter}
            onChange={(status) => {
              setStatusFilter(status);
              setPage(1);
              setSelectedInvoiceId(null);
            }}
            style={{ width: 180 }}
            allowClear
            options={[
              { value: "DRAFT", label: "Bản nháp" },
              { value: "POSTED", label: "Đã ghi nhận (phát hành)" },
              { value: "CANCELLED", label: "Đã hủy" },
            ]}
          />
          <RangePicker
            value={dateRange}
            onChange={(dates) => {
              setDateRange(dates ? [dates[0], dates[1]] : [null, null]);
              setPage(1);
              setSelectedInvoiceId(null);
            }}
          />
          <Button icon={<ReloadOutlined spin={isFetching} />} onClick={() => refetch()}>
            Làm mới
          </Button>
        </Space>
      </Card>

      <AdvancedSearch filter={advanced} onResetAll={() => { setStatusFilter(undefined); setDateRange([null, null]); }} />

      <div className={`invoice-workspace${selectedInvoiceId ? " invoice-workspace-has-selection" : ""}`}>
        <section className="invoice-list-panel" aria-labelledby="invoice-list-title">
          <div className="invoice-panel-heading">
            <Title level={5} id="invoice-list-title">Danh sách hóa đơn</Title>
            <Text type="secondary">Bấm vào một dòng để xem chi tiết</Text>
          </div>
          <ApiStateWrapper
            isLoading={isLoading}
            isError={isError}
            error={error}
            isEmpty={!data || data.data.length === 0}
            emptyDescription="Không tìm thấy hóa đơn nào"
            onRetry={() => refetch()}
          >
            {data && (
              <Table
                dataSource={data.data}
                columns={columns}
                rowKey="id"
                size="small"
                tableLayout="fixed"
                rowClassName={(record) => `invoice-preview-row${record.id === selectedInvoiceId ? " invoice-selected-row" : ""}`}
                onRow={(record) => ({
                  onClick: () => setSelectedInvoiceId(record.id),
                  tabIndex: 0,
                  "aria-label": `Xem hóa đơn ${record.invoiceCode}`,
                  "aria-selected": record.id === selectedInvoiceId,
                  "aria-controls": "invoice-detail-panel",
                  onKeyDown: (event) => {
                    if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) {
                      event.preventDefault();
                      setSelectedInvoiceId(record.id);
                    }
                  },
                })}
                pagination={{
                  current: data.meta.page,
                  pageSize: data.meta.limit,
                  total: data.meta.total,
                  showSizeChanger: true,
                  size: "small",
                  showLessItems: true,
                  onChange: (p, l) => {
                    setPage(p);
                    setLimit(l);
                    setSelectedInvoiceId(null);
                  },
                }}
              />
            )}
          </ApiStateWrapper>
        </section>
        <section ref={detailPanelRef} className="invoice-detail-panel" id="invoice-detail-panel" aria-labelledby="invoice-detail-title">
          <div className="invoice-panel-heading">
            {selectedInvoiceId && (
              <Button className="invoice-back-to-list" icon={<ArrowLeftOutlined />} onClick={() => setSelectedInvoiceId(null)}>
                Danh sách hóa đơn
              </Button>
            )}
            <Title level={5} id="invoice-detail-title">Chi tiết hóa đơn</Title>
          </div>
          <div className="invoice-detail-body">
            {selectedInvoiceId ? (
              <InvoiceDetailContent key={selectedInvoiceId} id={selectedInvoiceId} embedded onDeleted={() => setSelectedInvoiceId(null)} />
            ) : (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chọn một hóa đơn bên trái để xem chi tiết" />
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
