import { Table, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { ReportCell, ReportMatrix, ReportMatrixRow } from '@halora/api-client';

const money = (value: string) => `${BigInt(value).toLocaleString('vi-VN')} ₫`;
const rendered = (cell: ReportCell, quantity: boolean) => quantity ? cell.quantity!.toLocaleString('vi-VN') : <Typography.Text className={BigInt(cell.amount) < 0n ? 'reports-negative' : undefined}>{money(cell.amount)}</Typography.Text>;
export function ReportMatrixTable({ report, page, limit, local, onPageChange }: { report: ReportMatrix; page: number; limit: number; local: boolean; onPageChange: (page: number, limit: number) => void }) {
  const products = report.type === 'products', summary = report.type === 'summary';
  let amountWidth = 180, quantityWidth = 110;
  for (const row of [...report.rows, ...(report.totals ? [report.totals] : [])]) for (const value of [...row.values, row.total]) {
    amountWidth = Math.max(amountWidth, money(value.amount).length * 8 + 32);
    if (products) quantityWidth = Math.max(quantityWidth, value.quantity!.toLocaleString('vi-VN').length * 8 + 32);
  }
  const columns: ColumnsType<ReportMatrixRow> = [
    ...(!summary ? [{ title: 'Mã', key: 'code', dataIndex: 'code', fixed: 'left' as const, width: 110 }] : []),
    { title: summary ? 'Chỉ tiêu' : 'Tên', dataIndex: 'name', key: 'name', fixed: 'left', width: summary ? 160 : 240, render: (value: string) => <Typography.Text strong={summary}>{value}</Typography.Text> },
    ...report.periods.map((period, index) => products ? { title: period.label, key: period.key, children: [
      { title: 'Số lượng', key: period.key + '-quantity', width: quantityWidth, align: 'right' as const, render: (_: unknown, row: ReportMatrixRow) => rendered(row.values[index], true) },
      { title: 'Thành tiền', key: period.key + '-amount', width: amountWidth, align: 'right' as const, render: (_: unknown, row: ReportMatrixRow) => rendered(row.values[index], false) },
    ] } : { title: period.label, key: period.key, width: amountWidth, align: 'right' as const, render: (_: unknown, row: ReportMatrixRow) => rendered(row.values[index], false) }),
    ...(products ? [{ title: 'Tổng cộng', key: 'total', children: [
      { title: 'Số lượng', key: 'total-quantity', width: quantityWidth, align: 'right' as const, render: (_: unknown, row: ReportMatrixRow) => <strong>{rendered(row.total, true)}</strong> },
      { title: 'Thành tiền', key: 'total-amount', width: amountWidth, align: 'right' as const, render: (_: unknown, row: ReportMatrixRow) => <strong>{rendered(row.total, false)}</strong> },
    ] }] : [{ title: 'Tổng cộng', key: 'total', width: amountWidth, align: 'right' as const, render: (_: unknown, row: ReportMatrixRow) => <strong>{rendered(row.total, false)}</strong> }]),
  ];
  const rows = local && !summary ? report.rows.slice((page - 1) * limit, page * limit) : report.rows;
  return <Table<ReportMatrixRow> className="reports-matrix" columns={columns} dataSource={rows} rowKey="key" size="middle" bordered tableLayout="fixed" locale={{ emptyText: 'Không có chứng từ phát sinh trong kỳ đã chọn' }} scroll={{ x: (summary ? 160 : 350) + (report.periods.length + 1) * (products ? amountWidth + quantityWidth : amountWidth) }} pagination={summary ? false : { current: page, pageSize: limit, total: report.meta.total, showSizeChanger: true, onChange: onPageChange }} summary={() => report.totals ? <Table.Summary fixed>
    <Table.Summary.Row>
      <Table.Summary.Cell index={0} colSpan={2}><strong>Tổng cộng</strong></Table.Summary.Cell>
      {report.totals.values.flatMap((value, index) => products ? [<Table.Summary.Cell key={index + '-q'} index={2 + index * 2} align="right"><strong>{rendered(value, true)}</strong></Table.Summary.Cell>, <Table.Summary.Cell key={index + '-a'} index={3 + index * 2} align="right"><strong>{rendered(value, false)}</strong></Table.Summary.Cell>] : [<Table.Summary.Cell key={index} index={2 + index} align="right"><strong>{rendered(value, false)}</strong></Table.Summary.Cell>])}
      {products && <Table.Summary.Cell index={2 + report.periods.length * 2} align="right"><strong>{rendered(report.totals.total, true)}</strong></Table.Summary.Cell>}
      <Table.Summary.Cell index={2 + report.periods.length * (products ? 2 : 1) + (products ? 1 : 0)} align="right"><strong>{rendered(report.totals.total, false)}</strong></Table.Summary.Cell>
    </Table.Summary.Row>
  </Table.Summary> : null} />;
}
