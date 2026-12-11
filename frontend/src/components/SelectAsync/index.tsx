import { useState, useEffect, useCallback } from 'react';
import { request } from '@/request';
import { Select, Tag } from 'antd';
import { useNavigate } from 'react-router-dom';
import color from '@/utils/color';
import useLanguage from '@/locale/useLanguage';

const SelectAsync = ({
  entity,
  displayLabels = ['name'],
  outputValue = '_id',
  redirectLabel = '',
  withRedirect = false,
  urlToRedirect = '/',
  placeholder = '请选择',
  value,
  onChange,
}: any) => {
  const translate = useLanguage();
  const [selectOptions, setOptions]: any = useState([]);
  const [currentValue, setCurrentValue]: any = useState(undefined);
  const [loading, setLoading]: any = useState(false);

  const navigate = useNavigate();

  const fetchList = useCallback(async () => {
    setLoading(true);
    try {
      const res: any = await request.list({ entity });
      if (res?.success && Array.isArray(res.result)) {
        setOptions(res.result);
      }
    } finally {
      setLoading(false);
    }
  }, [entity]);

  useEffect(() => {
    fetchList();
  }, [fetchList]);

  useEffect(() => {
    if (value !== undefined && value !== null) {
      const val = typeof value === 'object' ? value?.[outputValue] ?? value : value;
      setCurrentValue(val);
    } else {
      setCurrentValue(undefined);
    }
  }, [value, outputValue]);

  const labels = (optionField: any) => {
    return displayLabels
      .map((x: any) => optionField[x])
      .filter((v: any) => v !== undefined && v !== null && v !== '')
      .join(' ');
  };

  const handleSelectChange = (newValue: any) => {
    if (newValue === 'redirectURL') {
      navigate(urlToRedirect);
      return;
    }
    const val = typeof newValue === 'object' ? newValue?.[outputValue] ?? newValue : newValue;
    setCurrentValue(val);
    if (onChange) onChange(val);
  };

  const optionsList = () => {
    const list: any[] = [];
    selectOptions.forEach((optionField: any) => {
      const optVal = optionField[outputValue] ?? optionField;
      const label = labels(optionField);
      const currentColor = optionField[outputValue]?.color ?? optionField?.color;
      const labelColor = color.find((x: any) => x.color === currentColor);
      list.push({ value: optVal, label, color: labelColor?.color });
    });
    return list;
  };

  return (
    <Select
      showSearch
      allowClear
      loading={loading}
      value={currentValue}
      onChange={handleSelectChange}
      onOpenChange={(open) => {
        if (open) fetchList();
      }}
      placeholder={placeholder}
      optionFilterProp="label"
      style={{ width: '100%' }}
    >
      {optionsList()?.map((option: any) => (
        <Select.Option key={String(option.value)} value={option.value} label={option.label}>
          {option.color ? (
            <Tag bordered={false} color={option.color}>
              {option.label}
            </Tag>
          ) : (
            option.label
          )}
        </Select.Option>
      ))}
      {withRedirect && (
        <Select.Option value={'redirectURL'}>{`+ ` + translate(redirectLabel)}</Select.Option>
      )}
    </Select>
  );
};

export default SelectAsync;
