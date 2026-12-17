import React, { useState } from 'react';
import { Alert, Button, Image, Space, Typography, Upload } from 'antd';
import { PictureOutlined, UploadOutlined } from '@ant-design/icons';
import { ApiClientError } from '@halora/api-client';
import { apiClient } from '../../api';

interface BannerUploadProps {
  value?: string | null;
  onChange?: (id: string | null) => void;
  initialUrl?: string | null;
  onUploadingChange?: (uploading: boolean) => void;
}

export const BannerUpload: React.FC<BannerUploadProps> = ({
  value,
  onChange,
  initialUrl,
  onUploadingChange,
}) => {
  const [uploaded, setUploaded] = useState<{ id: string; url: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const url = uploaded && uploaded.id === value ? uploaded.url : initialUrl || null;

  const upload = async (file: File) => {
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 8 * 1024 * 1024) {
      setError('Chọn ảnh PNG, JPEG hoặc WebP, dung lượng tối đa 8 MB.');
      return false;
    }
    setBusy(true);
    onUploadingChange?.(true);
    setError(null);
    try {
      const body = new FormData();
      body.append('file', file);
      const media = await apiClient.media.upload(body);
      setUploaded(media);
      onChange?.(media.id);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Không tải được ảnh. Vui lòng thử lại.');
    } finally {
      setBusy(false);
      onUploadingChange?.(false);
    }
    return false;
  };

  return (
    <Space direction="vertical" style={{ width: '100%' }}>
      {url ? (
        <div style={{ position: 'relative', width: '100%', borderRadius: 8, overflow: 'hidden', border: '1px solid #eee' }}>
          <Image
            src={url}
            alt="Ảnh banner"
            width="100%"
            height={160}
            style={{ objectFit: 'cover', borderRadius: 8 }}
          />
        </div>
      ) : (
        <div
          style={{
            width: '100%',
            height: 140,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            background: '#fafafa',
            border: '1px dashed #d9d9d9',
            borderRadius: 8,
            color: '#8c8c8c',
            gap: 8,
          }}
        >
          <PictureOutlined style={{ fontSize: 32, color: '#c05c74' }} />
          <Typography.Text type="secondary" style={{ fontSize: 13 }}>
            Chưa có ảnh banner được chọn
          </Typography.Text>
        </div>
      )}

      <Upload
        accept="image/png,image/jpeg,image/webp"
        showUploadList={false}
        beforeUpload={upload}
        disabled={busy}
      >
        <Button icon={<UploadOutlined />} loading={busy}>
          {url ? 'Thay đổi ảnh banner' : 'Tải lên ảnh banner'}
        </Button>
      </Upload>

      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
        Khuyến nghị tỷ lệ ngang 16:9 hoặc 21:9 (ví dụ: 1920×800 px hoặc 1200×500 px). PNG, JPEG hoặc WebP tối đa 8 MB.
      </Typography.Text>

      {error && <Alert type="error" showIcon message={error} />}
    </Space>
  );
};
