import { useState, useEffect, useCallback, useMemo } from 'react';
import { useSelector } from 'react-redux';
import { useLocation, useNavigate } from 'react-router-dom';
import { Badge, Button, Empty, Popover, Space, Tabs, Tag, Typography } from 'antd';
import { BellOutlined, CheckOutlined, ReloadOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { selectCurrentAdmin } from '@/redux/auth/selectors';
import { tradeGet } from '@/request/tradeApi';
import { useRealtimeRefresh } from '@/realtime/tradeRealtime';

const { Text } = Typography;

interface NotificationItem {
  id: string;
  level: 'error' | 'warning' | 'info' | 'success';
  category: string;
  title: string;
  description: string;
  link: string;
  createdAt: string;
}

const LEVEL_COLOR: Record<string, string> = {
  error: 'red',
  warning: 'orange',
  success: 'green',
  info: 'blue',
};

function loadReadSet(storageKey: string): Set<string> {
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? new Set(arr) : new Set();
  } catch {
    return new Set();
  }
}

function saveReadSet(storageKey: string, set: Set<string>) {
  try {
    const arr = Array.from(set).slice(-300);
    window.localStorage.setItem(storageKey, JSON.stringify(arr));
  } catch {
    // ignore storage quota errors
  }
}

export default function TradeNotificationBell() {
  const navigate = useNavigate();
  const location = useLocation();
  const currentAdmin: any = useSelector(selectCurrentAdmin);
  const adminId = String(currentAdmin?._id || 'anon');
  const storageKey = `ruiking_read_notifs_${adminId}`;

  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [tab, setTab] = useState<'unread' | 'all'>('unread');
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [readIds, setReadIds] = useState<Set<string>>(() => loadReadSet(storageKey));

  useEffect(() => {
    setReadIds(loadReadSet(storageKey));
  }, [storageKey]);

  const fetchNotifications = useCallback(async () => {
    setLoading(true);
    try {
      const res: any = await tradeGet('notification/my');
      if (res?.success && Array.isArray(res.result?.items)) {
        setItems(res.result.items);
      }
    } catch {
      // silent background polling
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchNotifications();
  }, [fetchNotifications, location.pathname]);

  useRealtimeRefresh(['*'], fetchNotifications);

  const unreadItems = useMemo(
    () => items.filter((item) => !readIds.has(item.id)),
    [items, readIds]
  );

  const markAsRead = (id: string) => {
    const next = new Set(readIds);
    next.add(id);
    setReadIds(next);
    saveReadSet(storageKey, next);
  };

  const markAllRead = () => {
    const next = new Set(readIds);
    items.forEach((it) => next.add(it.id));
    setReadIds(next);
    saveReadSet(storageKey, next);
  };

  const handleClickItem = (item: NotificationItem) => {
    markAsRead(item.id);
    setOpen(false);
    if (item.link) {
      navigate(item.link);
    }
  };

  const displayList = tab === 'unread' ? unreadItems : items;

  const content = (
    <div style={{ width: 380 }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 8,
        }}
      >
        <Text strong style={{ fontSize: 14 }}>
          与我相关的消息提醒
        </Text>
        <Space size={4}>
          {unreadItems.length > 0 && (
            <Button type="link" size="small" icon={<CheckOutlined />} onClick={markAllRead}>
              全部已读
            </Button>
          )}
          <Button
            type="text"
            size="small"
            icon={<ReloadOutlined spin={loading} />}
            onClick={fetchNotifications}
          />
        </Space>
      </div>

      <Tabs
        size="small"
        activeKey={tab}
        onChange={(k) => setTab(k as 'unread' | 'all')}
        style={{ marginBottom: 8 }}
        items={[
          { key: 'unread', label: `未读 (${unreadItems.length})` },
          { key: 'all', label: `全部 (${items.length})` },
        ]}
      />

      <div style={{ maxHeight: 380, overflowY: 'auto' }}>
        {displayList.length === 0 ? (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description={tab === 'unread' ? '暂无未读提醒' : '暂无相关提醒'}
            style={{ margin: '24px 0' }}
          />
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {displayList.map((item) => {
              const isUnread = !readIds.has(item.id);
              return (
                <div
                  key={item.id}
                  onClick={() => handleClickItem(item)}
                  style={{
                    cursor: 'pointer',
                    padding: '8px 10px',
                    borderRadius: 6,
                    border: '1px solid var(--rk-border, #f0f0f0)',
                    background: isUnread
                      ? item.level === 'error'
                        ? 'var(--rk-err-card-bg, #fff1f0)'
                        : item.level === 'warning'
                        ? 'var(--rk-warn-card-bg, #fffbe6)'
                        : 'var(--rk-info-card-bg, #f0f7ff)'
                      : 'var(--rk-bg-surface, #fff)',
                    transition: 'background 0.2s',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: 3,
                    }}
                  >
                    <Space size={4}>
                      {isUnread && (
                        <span
                          className={`ruiking-pulse-dot${item.level === 'error' ? ' ruiking-pulse-dot-red' : ''}`}
                        />
                      )}
                      <Tag color={LEVEL_COLOR[item.level] || 'blue'} style={{ margin: 0, fontSize: 11 }}>
                        {item.category}
                      </Tag>
                    </Space>
                    <Text type="secondary" style={{ fontSize: 11 }}>
                      {item.createdAt ? dayjs(item.createdAt).format('MM-DD HH:mm') : ''}
                    </Text>
                  </div>
                  <div style={{ fontWeight: isUnread ? 600 : 400, fontSize: 13, color: 'var(--rk-text-primary, #222)' }}>
                    {item.title}
                  </div>
                  {item.description && (
                    <div
                      style={{
                        fontSize: 12,
                        color: 'var(--rk-text-secondary, #666)',
                        marginTop: 2,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                      title={item.description}
                    >
                      {item.description}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <Popover
      content={content}
      trigger="click"
      placement="bottomRight"
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen);
        if (nextOpen) fetchNotifications();
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', cursor: 'pointer' }}>
        <Badge count={unreadItems.length} size="small" offset={[-2, 4]}>
          <Button
            type="text"
            shape="circle"
            size="large"
            icon={
              <BellOutlined
                style={{
                  fontSize: 19,
                  color: unreadItems.length > 0 ? '#fa8c16' : '#555',
                }}
              />
            }
          />
        </Badge>
      </div>
    </Popover>
  );
}
