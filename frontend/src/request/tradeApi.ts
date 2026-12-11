import axios from 'axios';
import { API_BASE_URL, BASE_URL } from '@/config/serverApiConfig';
import storePersist from '@/redux/storePersist';
import errorHandler from './errorHandler';
import successHandler from './successHandler';

export function getAuthHeaders() {
  const auth = storePersist.get('auth') as { current?: { token?: string } } | undefined;
  const headers: Record<string, string> = {};
  if (auth?.current?.token) {
    headers['Authorization'] = `Bearer ${auth.current.token}`;
  }
  return headers;
}

export function resolveFileUrl(url?: string) {
  if (!url) return '';
  if (/^https?:\/\//i.test(url) || url.startsWith('data:')) return url;
  const base = BASE_URL.replace(/\/$/, '');
  return url.startsWith('/') ? `${base}${url}` : `${base}/${url}`;
}

function getClient() {
  return axios.create({
    baseURL: API_BASE_URL,
    withCredentials: true,
    headers: getAuthHeaders(),
  });
}

export async function tradeGet(path: string, notifyOnFailed = false) {
  try {
    const res = await getClient().get(path);
    return res.data;
  } catch (err) {
    return errorHandler(err, { notifyOnFailed });
  }
}

export async function tradePost(path: string, data: Record<string, unknown> = {}, notify = true) {
  try {
    const res = await getClient().post(path, data);
    if (notify) {
      successHandler(res, { notifyOnSuccess: true, notifyOnFailed: true });
    }
    return res.data;
  } catch (err) {
    return errorHandler(err);
  }
}

export async function tradePatch(path: string, data: Record<string, unknown> = {}, notify = true) {
  try {
    const res = await getClient().patch(path, data);
    if (notify) {
      successHandler(res, { notifyOnSuccess: true, notifyOnFailed: true });
    }
    return res.data;
  } catch (err) {
    return errorHandler(err);
  }
}

export async function tradeDelete(path: string, notify = true) {
  try {
    const res = await getClient().delete(path);
    if (notify) {
      successHandler(res, { notifyOnSuccess: true, notifyOnFailed: true });
    }
    return res.data;
  } catch (err) {
    return errorHandler(err);
  }
}

export async function tradeUpload(path: string, file: File, notify = true) {
  try {
    const formData = new FormData();
    formData.append('file', file);
    const res = await axios.post(`${API_BASE_URL}${path}`, formData, {
      withCredentials: true,
      headers: {
        ...getAuthHeaders(),
        'Content-Type': 'multipart/form-data',
      },
    });
    if (notify) {
      successHandler(res, { notifyOnSuccess: true, notifyOnFailed: true });
    }
    return res.data;
  } catch (err) {
    return errorHandler(err);
  }
}

export async function tradeDownload(path: string, fallbackFileName: string) {
  try {
    const res = await axios.get(`${API_BASE_URL}${path}`, {
      withCredentials: true,
      headers: getAuthHeaders(),
      responseType: 'blob',
    });
    const blob = new Blob([res.data]);
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fallbackFileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
    return true;
  } catch (err) {
    errorHandler(err);
    return false;
  }
}
