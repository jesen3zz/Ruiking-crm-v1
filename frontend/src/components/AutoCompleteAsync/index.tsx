import { useState, useEffect, useCallback } from 'react';

import { request } from '@/request';
import useDebounce from '@/hooks/useDebounce';
import { useNavigate } from 'react-router-dom';

import { Select, Empty } from 'antd';
import useLanguage from '@/locale/useLanguage';

export default function AutoCompleteAsync({
  entity,
  displayLabels = ['name'],
  searchFields = 'name',
  outputValue = '_id',
  redirectLabel = 'Add New',
  withRedirect = false,
  urlToRedirect = '/',
  placeholder,
  value,
  onChange,
}: any) {
  const translate = useLanguage();
  const navigate = useNavigate();

  const addNewValue = { value: 'redirectURL', label: `+ ${translate(redirectLabel)}` };

  const [selectOptions, setOptions]: any = useState([]);
  const [currentValue, setCurrentValue]: any = useState(undefined);
  const [loading, setLoading]: any = useState(false);
  const [valToSearch, setValToSearch]: any = useState('');
  const [debouncedValue, setDebouncedValue]: any = useState('');

  const [, cancel]: any = useDebounce(
    () => {
      setDebouncedValue(valToSearch);
    },
    300,
    [valToSearch]
  );

  const fetchOptions = useCallback(
    async (queryText: string) => {
      setLoading(true);
      try {
        const res: any = await request.search({
          entity,
          options: {
            q: queryText || '',
            fields: searchFields,
          },
        });
        if (res?.success && Array.isArray(res.result)) {
          setOptions(res.result);
        } else {
          setOptions([]);
        }
      } catch {
        setOptions([]);
      } finally {
        setLoading(false);
      }
    },
    [entity, searchFields]
  );

  useEffect(() => {
    fetchOptions(debouncedValue);
    return () => {
      cancel();
    };
  }, [debouncedValue, fetchOptions]);

  // Keep controlled value synced (supports both populated object and raw _id string)
  useEffect(() => {
    if (value === undefined || value === null || value === '') {
      setCurrentValue(undefined);
      return;
    }
    if (typeof value === 'object') {
      const id = value[outputValue] ?? value._id;
      setCurrentValue(id);
      setOptions((prev: any[]) => {
        const exists = prev.some((opt) => (opt?.[outputValue] ?? opt) === id);
        return exists ? prev : [value, ...prev];
      });
    } else {
      setCurrentValue(value);
    }
  }, [value, outputValue]);

  const handleSelectChange = (newValue: any) => {
    if (newValue === 'redirectURL' && withRedirect) {
      navigate(urlToRedirect);
      return;
    }
    const normalized =
      newValue && typeof newValue === 'object' ? newValue[outputValue] ?? newValue : newValue;
    setCurrentValue(normalized);
    if (onChange) {
      onChange(normalized);
    }
  };

  const labels = (optionField: any) => {
    if (!optionField || typeof optionField !== 'object') return String(optionField || '');
    return displayLabels
      .map((x: any) => optionField[x])
      .filter((v: any) => v !== undefined && v !== null && v !== '')
      .join(' - ');
  };

  return (
    <Select
      loading={loading}
      showSearch
      allowClear
      placeholder={placeholder || translate('search')}
      defaultActiveFirstOption={false}
      filterOption={false}
      notFoundContent={loading ? '搜索中...' : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} />}
      value={currentValue}
      onSearch={(text) => setValToSearch(text)}
      onOpenChange={(open) => {
        if (open) {
          fetchOptions(valToSearch);
        }
      }}
      onClear={() => {
        setValToSearch('');
        setCurrentValue(undefined);
        if (onChange) onChange(undefined);
      }}
      onChange={handleSelectChange}
      style={{ width: '100%', minWidth: '180px' }}
    >
      {selectOptions.map((optionField: any) => {
        const optVal = optionField?.[outputValue] ?? optionField;
        return (
          <Select.Option key={String(optVal)} value={optVal}>
            {labels(optionField)}
          </Select.Option>
        );
      })}
      {withRedirect && (
        <Select.Option value={addNewValue.value}>{addNewValue.label}</Select.Option>
      )}
    </Select>
  );
}
