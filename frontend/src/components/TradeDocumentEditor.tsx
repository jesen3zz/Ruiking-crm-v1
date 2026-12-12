import { useState, useEffect, useMemo } from 'react';
import { useSelector } from 'react-redux';
import {
  Modal,
  Form,
  Input,
  InputNumber,
  Select,
  DatePicker,
  Row,
  Col,
  Button,
  Table,
  Tag,
  Space,
  Image,
  Divider,
  Alert,
  Typography,
  Checkbox,
  message,
} from 'antd';
import {
  PlusOutlined,
  DeleteOutlined,
  ShoppingCartOutlined,
  CalculatorOutlined,
  PictureOutlined,
  SyncOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { selectCurrentAdmin } from '@/redux/auth/selectors';
import AutoCompleteAsync from '@/components/AutoCompleteAsync';
import { tradeGet, resolveFileUrl } from '@/request/tradeApi';
import { POPULAR_CURRENCIES, getCurrencyMeta } from '@/utils/currencies';

const { Text } = Typography;

export interface TradeDocEditorProps {
  mode: 'quote' | 'pi';
  open: boolean;
  initialDoc?: any;
  onCancel: () => void;
  onSave: (payload: Record<string, any>) => Promise<void>;
}

const DEFAULT_TRADE_TERM =
  'EXW: RUIKING Facility, No.19 Runke Road, Zhongxin Town, District, ZengCheng Guangzhou, China.';

export default function TradeDocumentEditor({
  mode,
  open,
  initialDoc,
  onCancel,
  onSave,
}: TradeDocEditorProps) {
  const currentAdmin: any = useSelector(selectCurrentAdmin);
  const [form] = Form.useForm();
  const activeCurrency = Form.useWatch('currency', form) || 'USD';
  const activeCurrencyMeta = getCurrencyMeta(activeCurrency);
  const [items, setItems] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [bankAccounts, setBankAccounts] = useState<any[]>([]);
  const [liveCurrencies, setLiveCurrencies] = useState<any[]>([]);
  const [rateSource, setRateSource] = useState<string>('');
  const [refreshingRates, setRefreshingRates] = useState(false);
  const [saving, setSaving] = useState(false);

  // Product picker modal
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerSearch, setPickerSearch] = useState('');
  const [pickerCat, setPickerCat] = useState<string>('');
  const [selectedProdIds, setSelectedProdIds] = useState<string[]>([]);

  // Per-row structured Specification & Accessories editor modal
  const [specModal, setSpecModal] = useState<{
    open: boolean;
    rowKey: string;
    rows: Array<{ label: string; value: string }>;
  }>({ open: false, rowKey: '', rows: [] });

  const openSpecEditor = (row: any) => {
    const lines = String(row.specification || '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const parsed =
      lines.length > 0
        ? lines.map((line) => {
            const idx = line.indexOf(':');
            if (idx > 0 && idx < 28) {
              return { label: line.slice(0, idx).trim(), value: line.slice(idx + 1).trim() };
            }
            return { label: '', value: line };
          })
        : [{ label: 'Accessories', value: '' }];
    setSpecModal({ open: true, rowKey: row._key, rows: parsed });
  };

  const saveSpecEditor = () => {
    const composed = specModal.rows
      .filter((r) => r.value.trim())
      .map((r) => (r.label.trim() ? `${r.label.trim()}: ${r.value.trim()}` : r.value.trim()))
      .join('\n');
    updateRow(specModal.rowKey, { specification: composed });
    setSpecModal({ open: false, rowKey: '', rows: [] });
  };

  const loadLiveRates = async (forceRefresh = false, autoApplyIfNew = false) => {
    setRefreshingRates(true);
    try {
      const res: any = await tradeGet(`exchange-rates${forceRefresh ? '?refresh=1' : ''}`);
      if (res?.success && res.result?.currencies) {
        const list = res.result.currencies;
        setLiveCurrencies(list);
        setRateSource(res.result.provider || '免费实时汇率');
        const curCode = String(form.getFieldValue('currency') || 'USD').toUpperCase();
        const found = list.find((c: any) => c.code === curCode);
        if (found?.rmbPerUnit && (forceRefresh || autoApplyIfNew)) {
          form.setFieldsValue({ exchangeRate: found.rmbPerUnit });
          if (forceRefresh) {
            message.success(`已刷新实时汇率：1 ${curCode} = ${found.rmbPerUnit} RMB`);
          }
        }
      }
    } finally {
      setRefreshingRates(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    // Load product catalog, configured receiving bank accounts, and live free exchange rates
    tradeGet('product/list?items=200&sortBy=created&sortValue=-1').then((res: any) => {
      if (res?.success && Array.isArray(res.result)) {
        setProducts(res.result);
      }
    });
    loadLiveRates(false, !initialDoc);
    tradeGet('trade-profile').then((res: any) => {
      if (res?.success && res.result) {
        const list = Array.isArray(res.result.bankAccounts) ? res.result.bankAccounts : [];
        setBankAccounts(list);
        if (!initialDoc?.bankAccountId && list.length > 0) {
          const cur = String(initialDoc?.currency || form.getFieldValue('currency') || 'USD').toUpperCase();
          const matched =
            list.find((b: any) => b.currency === cur && b.isDefault) ||
            list.find((b: any) => b.currency === cur) ||
            list.find((b: any) => b.isDefault) ||
            list[0];
          if (matched?.id) {
            form.setFieldsValue({ bankAccountId: matched.id });
          }
        }
        if (!initialDoc?.tradeTerm && res.result.defaultTradeTerm) {
          form.setFieldsValue({ tradeTerm: res.result.defaultTradeTerm });
        }
      }
    });

    if (initialDoc) {
      form.setFieldsValue({
        client: typeof initialDoc.client === 'object' ? initialDoc.client?._id : initialDoc.client,
        lead: typeof initialDoc.lead === 'object' ? initialDoc.lead?._id : initialDoc.lead,
        quoteCode: initialDoc.quoteCode || '',
        piCode: initialDoc.piCode || '',
        clientCode: initialDoc.clientCode || '',
        fromName: initialDoc.fromName || currentAdmin?.name || '',
        fromPhone: initialDoc.fromPhone || '',
        fromEmail: initialDoc.fromEmail || currentAdmin?.email || '',
        date: initialDoc.date ? dayjs(initialDoc.date) : dayjs(),
        validDays: initialDoc.validDays ?? 15,
        tradeTerm: initialDoc.tradeTerm || DEFAULT_TRADE_TERM,
        currency: initialDoc.currency || 'USD',
        bankAccountId: initialDoc.bankAccountId || undefined,
        exchangeRate: initialDoc.exchangeRate ?? 7.2,
        markupFactor: initialDoc.markupFactor ?? 1.1,
        depositPercent: initialDoc.depositPercent ?? 30,
        notes: initialDoc.notes || '',
      });
      setItems(
        (initialDoc.items || []).map((it: any, idx: number) => ({
          _key: it.lineId || it._id || `row_${idx}_${Date.now()}`,
          lineId: it.lineId,
          product: typeof it.product === 'object' ? it.product?._id : it.product,
          image: it.image || it.product?.image || '',
          model: it.model || it.productSnapshot?.sku || it.product?.sku || '',
          itemName: it.itemName || '',
          specification: it.specification || it.description || '',
          pkgL: Number(it.pkgL || 0),
          pkgW: Number(it.pkgW || 0),
          pkgH: Number(it.pkgH || 0),
          cbmPerUnit: Number(it.cbmPerUnit || 0),
          gwPerUnit: Number(it.gwPerUnit || 0),
          unit: it.unit || 'Unit',
          quantity: Number(it.quantity || 1),
          price: Number(it.price || 0),
          categoryMajor: it.categoryMajor || '',
          categoryMinor: it.categoryMinor || '',
          supplyType: it.supplyType || 'self_produced',
          supplierName: it.supplierName || '',
          supplierModel: it.supplierModel || '',
          moq: Number(it.moq || 1),
          purchasePriceRmb: Number(it.purchasePriceRmb || 0),
          suggestedPriceUsd: Number(it.suggestedPriceUsd || it.price || 0),
        }))
      );
    } else {
      form.resetFields();
      form.setFieldsValue({
        fromName: currentAdmin?.name || '',
        fromEmail: currentAdmin?.email || '',
        fromPhone: '',
        date: dayjs(),
        validDays: 15,
        tradeTerm: DEFAULT_TRADE_TERM,
        currency: 'USD',
        exchangeRate: 7.2,
        markupFactor: 1.1,
        depositPercent: 30,
        notes: '',
      });
      setItems([]);
    }
  }, [open, initialDoc, currentAdmin, form]);

  const exchangeRate = Form.useWatch('exchangeRate', form) || 7.2;
  const markupFactor = Form.useWatch('markupFactor', form) || 1.1;
  const depositPercent = Form.useWatch('depositPercent', form) ?? 30;

  const productMap = useMemo(() => {
    const map = new Map<string, any>();
    products.forEach((p) => map.set(p._id, p));
    return map;
  }, [products]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    products.forEach((p) => {
      const cat = p.categoryMajor || p.category?.name;
      if (cat) set.add(cat);
    });
    return Array.from(set);
  }, [products]);

  const buildRowFromProduct = (prod: any) => {
    const rate = Number(form.getFieldValue('exchangeRate') || 7.2) || 7.2;
    const markup = Number(form.getFieldValue('markupFactor') || 1.1) || 1.1;
    const defSup =
      (prod.suppliers || []).find((s: any) => s.isDefault) || (prod.suppliers || [])[0];
    const costRmb = Number(defSup?.purchasePriceRmb || prod.costPrice || 0);
    const suggestedUsd =
      costRmb > 0 ? Number(((costRmb / rate) * markup).toFixed(2)) : Number(prod.price || 0);
    const unitUsd = Number(prod.price || 0) > 0 ? Number(prod.price) : suggestedUsd;
    const L = Number(prod.pkgLengthMm || 0);
    const W = Number(prod.pkgWidthMm || 0);
    const H = Number(prod.pkgHeightMm || 0);
    const cbm =
      Number(prod.cbmPerUnit || 0) ||
      (L > 0 && W > 0 && H > 0 ? Number(((L * W * H) / 1_000_000_000).toFixed(4)) : 0);

    return {
      _key: `pick_${prod._id}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      product: prod._id,
      image: prod.image || '',
      model: prod.sku || '',
      itemName: prod.nameEn || prod.description || prod.name || '',
      specification: prod.specificationEn || prod.description || '',
      pkgL: L,
      pkgW: W,
      pkgH: H,
      cbmPerUnit: cbm,
      gwPerUnit: Number(prod.gwPerUnitKg || 0),
      unit: prod.unit || 'Unit',
      quantity: Number(defSup?.moq || prod.moq || 1),
      price: unitUsd,
      categoryMajor: prod.categoryMajor || prod.category?.name || '',
      categoryMinor: prod.categoryMinor || '',
      supplyType: prod.supplyType || 'self_produced',
      supplierName: defSup?.supplierName || '',
      supplierModel: defSup?.supplierModel || '',
      moq: Number(defSup?.moq || prod.moq || 1),
      purchasePriceRmb: costRmb,
      suggestedPriceUsd: suggestedUsd,
    };
  };

  const handleConfirmPick = () => {
    if (selectedProdIds.length === 0) {
      message.warning('请至少勾选一款产品');
      return;
    }
    const newRows = selectedProdIds
      .map((id) => productMap.get(id))
      .filter(Boolean)
      .map(buildRowFromProduct);
    setItems((prev) => [...prev, ...newRows]);
    setSelectedProdIds([]);
    setPickerOpen(false);
    message.success(`已自动带入 ${newRows.length} 款产品的全套报价字段`);
  };

  const handleAddBlankRow = () => {
    setItems((prev) => [
      ...prev,
      {
        _key: `manual_${Date.now()}`,
        image: '',
        model: '',
        itemName: '',
        specification: '',
        pkgL: 0,
        pkgW: 0,
        pkgH: 0,
        cbmPerUnit: 0,
        gwPerUnit: 0,
        unit: 'Unit',
        quantity: 1,
        price: 0,
        categoryMajor: '',
        categoryMinor: '',
        supplyType: 'self_produced',
        supplierName: '',
        supplierModel: '',
        moq: 1,
        purchasePriceRmb: 0,
        suggestedPriceUsd: 0,
      },
    ]);
  };

  const updateRow = (key: string, patch: Record<string, any>) => {
    setItems((prev) =>
      prev.map((row) => {
        if (row._key !== key) return row;
        const next = { ...row, ...patch };
        if ('pkgL' in patch || 'pkgW' in patch || 'pkgH' in patch) {
          const L = Number(next.pkgL || 0);
          const W = Number(next.pkgW || 0);
          const H = Number(next.pkgH || 0);
          if (L > 0 && W > 0 && H > 0) {
            next.cbmPerUnit = Number(((L * W * H) / 1_000_000_000).toFixed(4));
          }
        }
        if ('purchasePriceRmb' in patch) {
          const rmb = Number(next.purchasePriceRmb || 0);
          const rate = Number(exchangeRate || 7.2) || 7.2;
          const mk = Number(markupFactor || 1.1) || 1.1;
          next.suggestedPriceUsd = rmb > 0 ? Number(((rmb / rate) * mk).toFixed(2)) : next.price;
        }
        return next;
      })
    );
  };

  const handleSwitchSupplier = (rowKey: string, prodId: string, supplierName: string) => {
    const prod = productMap.get(prodId);
    const sup = (prod?.suppliers || []).find((s: any) => s.supplierName === supplierName);
    if (sup) {
      const rate = Number(exchangeRate || 7.2) || 7.2;
      const mk = Number(markupFactor || 1.1) || 1.1;
      const costRmb = Number(sup.purchasePriceRmb || 0);
      const suggestedUsd = costRmb > 0 ? Number(((costRmb / rate) * mk).toFixed(2)) : 0;
      updateRow(rowKey, {
        supplierName: sup.supplierName,
        supplierModel: sup.supplierModel || '',
        moq: sup.moq || 1,
        purchasePriceRmb: costRmb,
        suggestedPriceUsd: suggestedUsd,
      });
    } else {
      updateRow(rowKey, { supplierName });
    }
  };

  const recalcAllPricesByRate = () => {
    const rate = Number(exchangeRate || 7.2) || 7.2;
    const mk = Number(markupFactor || 1.1) || 1.1;
    setItems((prev) =>
      prev.map((row) => {
        const rmb = Number(row.purchasePriceRmb || 0);
        if (rmb <= 0) return row;
        const usd = Number(((rmb / rate) * mk).toFixed(2));
        return { ...row, suggestedPriceUsd: usd, price: usd };
      })
    );
    message.success(`已按 汇率 ${rate} × 系数 ${mk} 重算所有含底价产品的美金单价`);
  };

  const totals = useMemo(() => {
    return items.reduce(
      (acc, r) => {
        const qty = Number(r.quantity || 0);
        acc.cbm += Number(r.cbmPerUnit || 0) * qty;
        acc.gw += Number(r.gwPerUnit || 0) * qty;
        acc.usd += Number(r.price || 0) * qty;
        return acc;
      },
      { cbm: 0, gw: 0, usd: 0 }
    );
  }, [items]);

  const handleOk = async () => {
    const values = await form.validateFields();
    if (items.length === 0) {
      message.warning('请至少点击【从产品库批量选品】添加一款产品');
      return;
    }
    const invalidRow = items.find((r) => !String(r.itemName || '').trim());
    if (invalidRow) {
      message.warning('有产品行缺少品名 (Description)，请补齐');
      return;
    }

    setSaving(true);
    try {
      const validDays = Number(values.validDays || 15);
      const docDate = values.date ? values.date : dayjs();
      await onSave({
        ...values,
        date: docDate.toISOString(),
        expiredDate: docDate.add(validDays, 'day').toISOString(),
        items: items.map(({ _key: _k, ...rest }) => ({
          ...rest,
          total: Number((Number(rest.quantity || 1) * Number(rest.price || 0)).toFixed(2)),
        })),
      });
    } finally {
      setSaving(false);
    }
  };

  const pickerFiltered = products.filter((p) => {
    if (pickerCat && (p.categoryMajor || p.category?.name) !== pickerCat) return false;
    if (!pickerSearch.trim()) return true;
    const kw = pickerSearch.toLowerCase();
    return (
      String(p.sku || '').toLowerCase().includes(kw) ||
      String(p.name || '').toLowerCase().includes(kw) ||
      String(p.nameEn || '').toLowerCase().includes(kw) ||
      String(p.categoryMinor || '').toLowerCase().includes(kw)
    );
  });

  const blueHeaderStyle = {
    background: 'var(--rk-blue-header, #d9e1f2)',
    color: 'var(--rk-blue-header-text, #1e293b)',
    fontWeight: 600,
  };
  const yellowHeaderStyle = {
    background: 'var(--rk-yellow-header, #fff59d)',
    color: 'var(--rk-yellow-text, #ad6800)',
    fontWeight: 600,
  };

  const tableColumns: any[] = [
    {
      title: 'No.',
      width: 48,
      onHeaderCell: () => ({ style: blueHeaderStyle }),
      render: (_: any, __: any, idx: number) => idx + 1,
    },
    {
      title: 'Picture',
      width: 68,
      onHeaderCell: () => ({ style: blueHeaderStyle }),
      render: (_: any, r: any) =>
        r.image ? (
          <Image src={resolveFileUrl(r.image)} width={48} height={48} style={{ objectFit: 'contain' }} />
        ) : (
          <PictureOutlined style={{ color: '#ccc', fontSize: 20 }} />
        ),
    },
    {
      title: 'Model',
      width: 110,
      onHeaderCell: () => ({ style: blueHeaderStyle }),
      render: (_: any, r: any) => (
        <Input
          size="small"
          value={r.model}
          placeholder="型号"
          onChange={(e) => updateRow(r._key, { model: e.target.value })}
        />
      ),
    },
    {
      title: 'Description',
      width: 170,
      onHeaderCell: () => ({ style: blueHeaderStyle }),
      render: (_: any, r: any) => (
        <Input
          size="small"
          value={r.itemName}
          placeholder="英文品名"
          onChange={(e) => updateRow(r._key, { itemName: e.target.value })}
        />
      ),
    },
    {
      title: 'Specification / 配件定制',
      width: 240,
      onHeaderCell: () => ({ style: blueHeaderStyle }),
      render: (_: any, r: any) => (
        <div>
          <Input.TextArea
            size="small"
            rows={2}
            value={r.specification}
            placeholder="规格参数 / 配件定制"
            onChange={(e) => updateRow(r._key, { specification: e.target.value })}
          />
          <Button
            type="link"
            size="small"
            style={{ padding: 0, fontSize: 12, marginTop: 2 }}
            onClick={() => openSpecEditor(r)}
          >
            + 逐项编辑规格 / 加配件定制
          </Button>
        </div>
      ),
    },
    {
      title: 'PKGS L×W×H (mm)',
      width: 170,
      onHeaderCell: () => ({ style: blueHeaderStyle }),
      render: (_: any, r: any) => (
        <Space size={2}>
          <InputNumber
            size="small"
            min={0}
            controls={false}
            style={{ width: 50 }}
            value={r.pkgL}
            placeholder="L"
            onChange={(v) => updateRow(r._key, { pkgL: v || 0 })}
          />
          <InputNumber
            size="small"
            min={0}
            controls={false}
            style={{ width: 50 }}
            value={r.pkgW}
            placeholder="W"
            onChange={(v) => updateRow(r._key, { pkgW: v || 0 })}
          />
          <InputNumber
            size="small"
            min={0}
            controls={false}
            style={{ width: 50 }}
            value={r.pkgH}
            placeholder="H"
            onChange={(v) => updateRow(r._key, { pkgH: v || 0 })}
          />
        </Space>
      ),
    },
    {
      title: 'CBM / G.W',
      width: 110,
      onHeaderCell: () => ({ style: blueHeaderStyle }),
      render: (_: any, r: any) => (
        <div style={{ fontSize: 12 }}>
          <div>单CBM: {Number(r.cbmPerUnit || 0).toFixed(2)}</div>
          <div>总CBM: <b>{(Number(r.cbmPerUnit || 0) * Number(r.quantity || 0)).toFixed(2)}</b></div>
          <div>总G.W: <b>{(Number(r.gwPerUnit || 0) * Number(r.quantity || 0)).toFixed(1)}kg</b></div>
        </div>
      ),
    },
    {
      title: 'Unit Price (USD)',
      width: 115,
      onHeaderCell: () => ({ style: blueHeaderStyle }),
      render: (_: any, r: any) => (
        <InputNumber
          size="small"
          min={0}
          prefix="$"
          style={{ width: '100%' }}
          value={r.price}
          onChange={(v) => updateRow(r._key, { price: v || 0 })}
        />
      ),
    },
    {
      title: 'QTY',
      width: 80,
      onHeaderCell: () => ({ style: blueHeaderStyle }),
      render: (_: any, r: any) => (
        <InputNumber
          size="small"
          min={1}
          style={{ width: '100%' }}
          value={r.quantity}
          onChange={(v) => updateRow(r._key, { quantity: v || 1 })}
        />
      ),
    },
    {
      title: 'Total (USD)',
      width: 105,
      onHeaderCell: () => ({ style: blueHeaderStyle }),
      render: (_: any, r: any) => (
        <Text strong style={{ color: '#0958d9' }}>
          ${(Number(r.price || 0) * Number(r.quantity || 0)).toFixed(2)}
        </Text>
      ),
    },
    // ===== RIGHT INTERNAL YELLOW ZONE (Hidden in Customer Export!) =====
    {
      title: '分类(大类/小类)',
      width: 140,
      onHeaderCell: () => ({ style: yellowHeaderStyle }),
      render: (_: any, r: any) => (
        <div style={{ fontSize: 11, background: 'var(--rk-yellow-bg, #fffde7)', padding: 4, borderRadius: 4 }}>
          <div>{r.categoryMajor || '-'}</div>
          <div style={{ color: '#888' }}>{r.categoryMinor || ''}</div>
        </div>
      ),
    },
    {
      title: '采购来源(多供应商)',
      width: 165,
      onHeaderCell: () => ({ style: yellowHeaderStyle }),
      render: (_: any, r: any) => {
        const prod = r.product ? productMap.get(r.product) : null;
        const supOptions = (prod?.suppliers || []).map((s: any) => ({
          value: s.supplierName,
          label: `${s.supplierName} (¥${s.purchasePriceRmb || 0})`,
        }));
        return (
          <div style={{ background: 'var(--rk-yellow-bg, #fffde7)', padding: 4, borderRadius: 4 }}>
            {supOptions.length > 0 ? (
              <Select
                size="small"
                style={{ width: '100%' }}
                value={r.supplierName || undefined}
                placeholder="选供应商"
                options={supOptions}
                onChange={(val) => handleSwitchSupplier(r._key, r.product, val)}
              />
            ) : (
              <Input
                size="small"
                value={r.supplierName}
                placeholder="供应商/自产工厂"
                onChange={(e) => updateRow(r._key, { supplierName: e.target.value })}
              />
            )}
            <div style={{ marginTop: 4 }}>
              <Select
                size="small"
                style={{ width: '100%' }}
                value={r.supplyType}
                options={[
                  { value: 'self_produced', label: '自产' },
                  { value: 'outsourced', label: '外购' },
                ]}
                onChange={(val) => updateRow(r._key, { supplyType: val })}
              />
            </div>
          </div>
        );
      },
    },
    {
      title: '供方型号 / MOQ',
      width: 115,
      onHeaderCell: () => ({ style: yellowHeaderStyle }),
      render: (_: any, r: any) => (
        <div style={{ fontSize: 11, background: 'var(--rk-yellow-bg, #fffde7)', padding: 4, borderRadius: 4 }}>
          <Input
            size="small"
            value={r.supplierModel}
            placeholder="供方型号"
            onChange={(e) => updateRow(r._key, { supplierModel: e.target.value })}
          />
          <div style={{ marginTop: 4 }}>MOQ: {r.moq || 1}</div>
        </div>
      ),
    },
    {
      title: `采购底价(RMB) / 参考${activeCurrency}`,
      width: 135,
      onHeaderCell: () => ({ style: yellowHeaderStyle }),
      render: (_: any, r: any) => (
        <div style={{ background: 'var(--rk-yellow-bg, #fffde7)', padding: 4, borderRadius: 4 }}>
          <InputNumber
            size="small"
            min={0}
            prefix="¥"
            style={{ width: '100%' }}
            value={r.purchasePriceRmb}
            onChange={(v) => updateRow(r._key, { purchasePriceRmb: v || 0 })}
          />
          <div style={{ fontSize: 11, color: '#ad6800', marginTop: 2 }}>
            参考: {activeCurrencyMeta.symbol}
            {Number(r.suggestedPriceUsd || 0).toFixed(2)}
          </div>
        </div>
      ),
    },
    {
      title: '删',
      width: 48,
      fixed: 'right' as const,
      render: (_: any, r: any) => (
        <Button
          type="text"
          danger
          size="small"
          icon={<DeleteOutlined />}
          onClick={() => setItems((prev) => prev.filter((x) => x._key !== r._key))}
        />
      ),
    },
  ];

  const isConfirmedPi =
    mode === 'pi' && initialDoc && !['draft', 'pending'].includes(initialDoc.status);

  return (
    <>
      <Modal
        title={
          mode === 'quote'
            ? initialDoc
              ? `编辑选品报价表 (${initialDoc.quoteCode || initialDoc.number})`
              : '新建外贸选品报价表 (Quotation)'
            : initialDoc
            ? isConfirmedPi
              ? `PI 升版改单 (${initialDoc.piCode || initialDoc.number} → V${(initialDoc.version || 1) + 1})`
              : `编辑形式发票草稿 (${initialDoc.piCode || initialDoc.number})`
            : '新建形式发票 (Proforma Invoice)'
        }
        open={open}
        onCancel={onCancel}
        onOk={handleOk}
        confirmLoading={saving}
        width="95vw"
        style={{ top: 16, maxWidth: 1420 }}
        okText={mode === 'quote' ? '保存报价表' : '保存 PI'}
      >
        {isConfirmedPi && (
          <Alert
            type="warning"
            showIcon
            style={{ marginBottom: 12 }}
            message="此 PI 已同步至跟单端。本次保存将自动升版，并把新增/数量变动/删除的产品行标红提醒跟单员核实。"
          />
        )}

        <Form form={form} layout="vertical" size="small">
          <Row gutter={10}>
            <Col span={5}>
              <Form.Item name="client" label="客户 (TO / Company)" rules={[{ required: true, message: '请选择客户' }]}>
                <AutoCompleteAsync
                  entity="client"
                  displayLabels={['name']}
                  searchFields="name,email"
                  withRedirect
                  urlToRedirect="/customer"
                  redirectLabel="add_new_client"
                  placeholder="选择客户"
                />
              </Form.Item>
            </Col>
            {mode === 'quote' && (
              <Col span={4}>
                <Form.Item name="lead" label="关联线索 (选填)">
                  <AutoCompleteAsync
                    entity="lead"
                    displayLabels={['firstName', 'company']}
                    searchFields="firstName,company"
                    placeholder="选择线索"
                  />
                </Form.Item>
              </Col>
            )}
            <Col span={4}>
              <Form.Item
                name={mode === 'quote' ? 'quoteCode' : 'piCode'}
                label={mode === 'quote' ? '报价单号 (留空自动生成)' : 'PI No. (留空自动生成)'}
              >
                <Input placeholder={mode === 'quote' ? 'QT-2026-0001' : 'RKJL260720CZ-01'} />
              </Form.Item>
            </Col>
            <Col span={3}>
              <Form.Item name="clientCode" label="Client Code">
                <Input placeholder="客户编码" />
              </Form.Item>
            </Col>
            <Col span={3}>
              <Form.Item name="date" label="Date">
                <DatePicker style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col span={2}>
              <Form.Item name="validDays" label="Valid(天)">
                <InputNumber min={1} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col span={3}>
              <Form.Item name="fromName" label="From (业务员)">
                <Input placeholder="Jack Liu" />
              </Form.Item>
            </Col>
          </Row>

          <Row gutter={10} align="bottom">
            <Col span={7}>
              <Form.Item name="tradeTerm" label="Trade Term (贸易条款)">
                <Input />
              </Form.Item>
            </Col>
            <Col span={3}>
              <Form.Item name="fromPhone" label="业务电话">
                <Input placeholder="+86 193..." />
              </Form.Item>
            </Col>
            <Col span={3}>
              <Form.Item name="fromEmail" label="业务 Email">
                <Input />
              </Form.Item>
            </Col>
            <Col span={3}>
              <Form.Item name="currency" label="结算币种（实时）">
                <Select
                  showSearch
                  optionFilterProp="label"
                  options={(liveCurrencies.length > 0 ? liveCurrencies : POPULAR_CURRENCIES).map((c: any) => ({
                    value: c.code,
                    label: `${c.code} (${String(c.symbol || c.code).trim()} ${c.nameZh})`,
                  }))}
                  onChange={(code) => {
                    const liveItem = liveCurrencies.find((c: any) => c.code === code);
                    const meta = getCurrencyMeta(code);
                    const matchedBank =
                      bankAccounts.find((b: any) => b.currency === code && b.isDefault) ||
                      bankAccounts.find((b: any) => b.currency === code);
                    form.setFieldsValue({
                      exchangeRate: liveItem?.rmbPerUnit || meta.defaultRateToCny,
                      ...(matchedBank?.id ? { bankAccountId: matchedBank.id } : {}),
                    });
                  }}
                />
              </Form.Item>
            </Col>
            <Col span={3}>
              <Form.Item
                name="exchangeRate"
                label={
                  <Space size={4}>
                    <span>汇率(RMB/{activeCurrency})</span>
                    <Button
                      type="link"
                      size="small"
                      style={{ padding: 0, height: 'auto', fontSize: 12 }}
                      icon={<SyncOutlined spin={refreshingRates} />}
                      title={rateSource ? `拉取最新免费实时汇率 (${rateSource})` : '拉取最新免费实时汇率'}
                      onClick={() => loadLiveRates(true)}
                    />
                  </Space>
                }
              >
                <InputNumber min={0.00001} step={0.05} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col span={2}>
              <Form.Item name="markupFactor" label="加价系数">
                <InputNumber min={0.5} step={0.05} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col span={3}>
              <Form.Item label=" ">
                <Button
                  block
                  icon={<CalculatorOutlined />}
                  onClick={recalcAllPricesByRate}
                  style={{
                    background: 'var(--rk-yellow-bg, #fffbe6)',
                    borderColor: '#faad14',
                    color: 'var(--rk-yellow-text, #ad6800)',
                  }}
                >
                  重算{activeCurrency}
                </Button>
              </Form.Item>
            </Col>
          </Row>

          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              margin: '6px 0 10px',
            }}
          >
            <Space>
              <Button
                type="primary"
                icon={<ShoppingCartOutlined />}
                onClick={() => setPickerOpen(true)}
              >
                从产品库批量挑产品（自动填图/规格/箱规/供应商）
              </Button>
              <Button icon={<PlusOutlined />} onClick={handleAddBlankRow}>
                手动新增空白行
              </Button>
            </Space>
            <Space>
              <Tag color="blue">左侧蓝色区 = 客户可见 & 导出列</Tag>
              <Tag color="gold">右侧黄色区 = 内部采购底价（导出客户版自动隐藏）</Tag>
            </Space>
          </div>

          <Table
            rowKey="_key"
            size="small"
            bordered
            columns={tableColumns}
            dataSource={items}
            pagination={false}
            scroll={{ x: 1850, y: 360 }}
            locale={{ emptyText: '请点击上方蓝色按钮【从产品库批量挑产品】自动生成报价明细' }}
          />

          <Row gutter={12} style={{ marginTop: 12 }} align="middle">
            <Col span={mode === 'pi' ? 6 : 8}>
              <Form.Item name="bankAccountId" label="收款银行账户（自动印在 PI / 报价底部）" style={{ marginBottom: 0 }}>
                <Select
                  allowClear
                  showSearch
                  optionFilterProp="label"
                  placeholder="在【系统设置】添加收款账户后可选"
                  options={bankAccounts.map((b: any) => ({
                    value: b.id,
                    label: `${b.label} (${b.currency})${b.accountNo ? ` · 尾号${String(b.accountNo).slice(-4)}` : ''}`,
                  }))}
                />
              </Form.Item>
            </Col>
            <Col span={mode === 'pi' ? 5 : 6}>
              <Form.Item name="notes" label="备注 (Notes)" style={{ marginBottom: 0 }}>
                <Input placeholder="补充付款说明、交期或定制备注..." />
              </Form.Item>
            </Col>
            {mode === 'pi' && (
              <Col span={3}>
                <Form.Item name="depositPercent" label="定金比例 (%)" style={{ marginBottom: 0 }}>
                  <InputNumber min={0} max={100} style={{ width: '100%' }} />
                </Form.Item>
              </Col>
            )}
            <Col span={10}>
              <div
                style={{
                  background: 'var(--rk-summary-bg, #f6ffed)',
                  border: '1px solid var(--rk-summary-border, #b7eb8f)',
                  borderRadius: 6,
                  padding: '8px 14px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  color: 'var(--rk-text-primary, #1e293b)',
                }}
              >
                <div>
                  Total CBM: <b>{totals.cbm.toFixed(2)} m³</b> ｜ TOTAL G.W:{' '}
                  <b>{totals.gw.toFixed(1)} KG</b>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div>
                    Total Price:{' '}
                    <Text strong style={{ fontSize: 17, color: 'var(--rk-summary-total, #0958d9)' }}>
                      {activeCurrencyMeta.symbol}
                      {totals.usd.toFixed(2)}
                    </Text>
                  </div>
                  {mode === 'pi' && (
                    <div style={{ fontSize: 12, color: 'var(--rk-summary-deposit, #389e0d)' }}>
                      应付定金 ({depositPercent}%): {activeCurrencyMeta.symbol}
                      {((totals.usd * Number(depositPercent || 0)) / 100).toFixed(2)}
                    </div>
                  )}
                </div>
              </div>
            </Col>
          </Row>
        </Form>
      </Modal>

      {/* Product Picker Cart Modal */}
      <Modal
        title="从产品库批量挑产品"
        open={pickerOpen}
        onCancel={() => setPickerOpen(false)}
        onOk={handleConfirmPick}
        okText={`加入已选产品 (${selectedProdIds.length})`}
        width={960}
      >
        <Space style={{ marginBottom: 12, width: '100%' }} wrap>
          <Input.Search
            allowClear
            placeholder="搜型号(Model) / 品名 / 小类..."
            style={{ width: 260 }}
            value={pickerSearch}
            onChange={(e) => setPickerSearch(e.target.value)}
          />
          <Select
            allowClear
            placeholder="按产品大类筛选"
            style={{ width: 200 }}
            value={pickerCat || undefined}
            options={categories.map((c) => ({ value: c, label: c }))}
            onChange={(v) => setPickerCat(v || '')}
          />
        </Space>

        <Table
          rowKey="_id"
          size="small"
          dataSource={pickerFiltered}
          pagination={{ pageSize: 8 }}
          rowSelection={{
            selectedRowKeys: selectedProdIds,
            onChange: (keys) => setSelectedProdIds(keys as string[]),
          }}
          columns={[
            {
              title: '图',
              dataIndex: 'image',
              width: 60,
              render: (img: string) =>
                img ? (
                  <Image src={resolveFileUrl(img)} width={44} height={44} style={{ objectFit: 'contain' }} />
                ) : (
                  <PictureOutlined style={{ color: '#ccc' }} />
                ),
            },
            {
              title: '型号 / 英文品名',
              render: (_: any, p: any) => (
                <div>
                  <Text strong>{p.sku || '-'}</Text> — {p.nameEn || p.name}
                  <div style={{ fontSize: 11, color: '#888' }}>
                    {p.categoryMajor || p.category?.name || ''}
                    {p.categoryMinor ? ` / ${p.categoryMinor}` : ''}
                  </div>
                </div>
              ),
            },
            {
              title: '箱规 / CBM / G.W',
              width: 170,
              render: (_: any, p: any) => (
                <div style={{ fontSize: 12 }}>
                  {p.pkgLengthMm || 0}×{p.pkgWidthMm || 0}×{p.pkgHeightMm || 0}mm
                  <div>
                    {Number(p.cbmPerUnit || 0).toFixed(2)}m³ / {Number(p.gwPerUnitKg || 0).toFixed(1)}kg
                  </div>
                </div>
              ),
            },
            {
              title: '默认采购来源',
              width: 150,
              render: (_: any, p: any) => {
                const def = (p.suppliers || []).find((s: any) => s.isDefault) || (p.suppliers || [])[0];
                return def ? (
                  <div style={{ fontSize: 12 }}>
                    <Tag color={p.supplyType === 'outsourced' ? 'gold' : 'green'}>
                      {def.supplierName}
                    </Tag>
                    <div>¥{def.purchasePriceRmb || 0}</div>
                  </div>
                ) : (
                  <span style={{ fontSize: 12, color: '#999' }}>¥{p.costPrice || 0}</span>
                );
              },
            },
            {
              title: '参考 USD',
              dataIndex: 'price',
              width: 95,
              render: (v: number) => <Text strong>${Number(v || 0).toFixed(2)}</Text>,
            },
          ]}
        />
      </Modal>

      {/* Per-row Structured Specification & Accessories Customization Modal */}
      <Modal
        title="逐项编辑规格参数 / 添加配件定制（仅影响本单，不改主产品库）"
        open={specModal.open}
        onCancel={() => setSpecModal({ open: false, rowKey: '', rows: [] })}
        onOk={saveSpecEditor}
        okText="应用到此产品行"
        width={680}
      >
        {specModal.rows.map((item, idx) => (
          <Row key={idx} gutter={8} align="middle" style={{ marginBottom: 8 }}>
            <Col span={8}>
              <Input
                size="small"
                value={item.label}
                placeholder="项目名（如 Accessories / Voltage）"
                onChange={(e) => {
                  const next = [...specModal.rows];
                  next[idx] = { ...next[idx], label: e.target.value };
                  setSpecModal({ ...specModal, rows: next });
                }}
              />
            </Col>
            <Col span={14}>
              <Input
                size="small"
                value={item.value}
                placeholder="内容（如 Extra 4 trays / 110V 60Hz US Plug）"
                onChange={(e) => {
                  const next = [...specModal.rows];
                  next[idx] = { ...next[idx], value: e.target.value };
                  setSpecModal({ ...specModal, rows: next });
                }}
              />
            </Col>
            <Col span={2}>
              <Button
                type="text"
                danger
                size="small"
                icon={<DeleteOutlined />}
                onClick={() =>
                  setSpecModal({
                    ...specModal,
                    rows: specModal.rows.filter((_, i) => i !== idx),
                  })
                }
              />
            </Col>
          </Row>
        ))}
        <Space wrap size={[6, 6]} style={{ marginTop: 8 }}>
          <Button
            type="dashed"
            size="small"
            icon={<PlusOutlined />}
            onClick={() =>
              setSpecModal({ ...specModal, rows: [...specModal.rows, { label: '', value: '' }] })
            }
          >
            自定义新增一行
          </Button>
          {['Accessories', 'Customization', 'Voltage & Plug', 'Optional Stand'].map((lbl) => (
            <Button
              key={lbl}
              size="small"
              onClick={() =>
                setSpecModal({ ...specModal, rows: [...specModal.rows, { label: lbl, value: '' }] })
              }
            >
              + {lbl}
            </Button>
          ))}
        </Space>
      </Modal>
    </>
  );
}
