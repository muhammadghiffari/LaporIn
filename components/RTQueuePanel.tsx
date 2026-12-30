'use client';

import Link from 'next/link';
import { useEffect, useState, useCallback, useMemo } from 'react';
import api, { semuaLaporan } from '@/lib/api';
import useAuthStore from '@/store/authStore';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { useToast } from '@/hooks/useToast';
import { ToastContainer } from './Toast';
import { DataGrid, GridColDef, GridActionsCellItem, GridToolbar } from '@mui/x-data-grid';
import { Box, Button, Chip, Paper, Tooltip } from '@mui/material';
import { FileDownload } from '@mui/icons-material';
import { exportToExcel, formatReportsForExcel } from '@/lib/exportToExcel';
import { labelStatus, colorStatus, getActiveStatuses, getEscalatedFilterParam, isEscalated, ESCALATION_LABEL, normalizeStatus, getAllStatuses } from '@/lib/status';

interface Report {
  id: number;
  title: string;
  description: string;
  category: string;
  urgency: string;
  status: string;
  location: string;
  created_at: string;
  user_name: string;
  rt_rw?: string;
  escalated?: boolean;
  escalated_at?: string | null;
  // Normalized status for filtering (completed -> resolved)
  statusFilter?: string;
}

export default function RTQueuePanel() {
  const { user } = useAuthStore();
  const [reports, setReports] = useState<Report[]>([]);
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [onlyActive, setOnlyActive] = useState(true);
  const [showEscalated, setShowEscalated] = useState(false);
  const { toasts, success, error: showError, removeToast } = useToast();
  const canManageStatus = hasPermission(user?.role, PERMISSIONS.REPORT_UPDATE_STATUS);
  const isAdminRW = user?.role === 'admin_rw';

  const fetchReports = useCallback(async (isBackgroundRefresh = false) => {
    if (!isBackgroundRefresh) {
      setLoading(true);
    }
    try {
      const params = new URLSearchParams();
      
      // Filter status aktif (pending, in_progress, awaiting_verification)
      if (onlyActive) {
        getActiveStatuses().forEach(s => params.append('status', s));
      }

      // Filter escalated untuk admin_rw
      if (isAdminRW && showEscalated) {
        params.append('escalated', '1');
      }

      const list = await semuaLaporan<Report>(params);
      
      // Sort by created_at desc (terbaru di atas)
      list.sort((a, b) => {
        const dateA = new Date(a.created_at).getTime();
        const dateB = new Date(b.created_at).getTime();
        return dateB - dateA;
      });
      
      // Add normalized status for filtering (completed -> resolved) so "Selesai" filter matches both
      const listWithFilter = list.map(r => ({ ...r, statusFilter: normalizeStatus(r.status) }));

      setReports(listWithFilter);
    } catch (e: any) {
      console.error('[RTQueuePanel] Error fetching reports:', e);
      setReports([]);
    } finally {
      setLoading(false);
    }
  }, [onlyActive, showEscalated]);

  useEffect(() => {
    if (user) {
      fetchReports();
    }
  }, [user, fetchReports]);

  // Realtime polling - refresh setiap 10 detik
  useEffect(() => {
    if (!user) return;
    
    const interval = setInterval(() => {
      setIsRefreshing(true);
      fetchReports(true).finally(() => {
        setTimeout(() => setIsRefreshing(false), 500);
      });
    }, 10000);

    return () => clearInterval(interval);
  }, [user, fetchReports]);

  const handleExportExcel = useCallback(() => {
    if (reports.length === 0) {
      showError('Tidak ada data untuk diekspor');
      return;
    }
    
    const formattedData = formatReportsForExcel(reports);
    exportToExcel(formattedData, 'laporan_warga', 'Laporan Warga');
    success('Data berhasil diekspor ke Excel');
  }, [reports, showError, success]);

  const columns: GridColDef[] = useMemo(() => [
    {
      field: 'title',
      headerName: 'Judul Laporan',
      flex: 2,
      minWidth: 200,
      renderCell: (params) => (
        <Box>
          <Link href={`/reports/${params.row.id}`} className="font-semibold text-blue-800 underline">
            {params.row.title}
          </Link>
          <Box sx={{ fontSize: '0.75rem', color: 'text.secondary', mt: 0.5 }}>
            {params.row.description?.substring(0, 100)}
            {params.row.description?.length > 100 ? '...' : ''}
          </Box>
        </Box>
      ),
    },
    {
      field: 'user_name',
      headerName: 'Pelapor',
      width: 150,
      filterable: true,
    },
    {
      field: 'urgency',
      headerName: 'Urgensi',
      width: 130,
      type: 'singleSelect',
      valueOptions: ['high', 'medium', 'low'],
      filterable: true,
      renderCell: (params) => {
        const colors: Record<string, { bg: string; color: string }> = {
          high: { bg: '#FEE2E2', color: '#991B1B' },
          medium: { bg: '#FEF3C7', color: '#92400E' },
          low: { bg: '#F3F4F6', color: '#374151' },
        };
        const color = colors[params.value] || colors.low;
        return (
          <Chip
            label={params.value || 'Belum diproses'}
            size="small"
            sx={{
              bgcolor: color.bg,
              color: color.color,
              fontWeight: 600,
            }}
          />
        );
      },
    },
    {
      field: 'statusFilter',
      headerName: 'Status',
      width: 140,
      type: 'singleSelect',
      valueOptions: getAllStatuses().map(s => ({ value: normalizeStatus(s), label: labelStatus(s) })),
      filterable: true,
      renderCell: (params) => {
        if (!params.row.status) return null;
        const label = labelStatus(params.row.status);
        const { bg, text } = colorStatus(params.row.status);
        return (
          <Chip
            label={label}
            size="small"
            sx={{ bgcolor: bg, color: text, fontWeight: 600 }}
          />
        );
      },
    },
    {
      field: 'escalated',
      headerName: 'Eskalasi',
      width: 120,
      filterable: true,
      renderCell: (params) => {
        if (isEscalated(params.row)) {
          return (
            <Chip
              label={ESCALATION_LABEL}
              size="small"
              variant="outlined"
              sx={{ borderColor: '#7C3AED', color: '#7C3AED', fontWeight: 600, fontSize: '0.65rem' }}
            />
          );
        }
        return null;
      },
    },
    {
      field: 'location',
      headerName: 'Lokasi',
      width: 180,
      filterable: true,
    },
    {
      field: 'created_at',
      headerName: 'Tanggal Dibuat',
      width: 180,
      type: 'dateTime',
      filterable: true,
      valueGetter: (value) => value ? new Date(value) : null,
      renderCell: (params) => {
        if (!params.value) return '-';
        return new Date(params.value).toLocaleString('id-ID', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        });
      },
    },
    {
      field: 'actions',
      type: 'actions',
      headerName: 'Aksi',
      width: 120,
      getActions: (params) => [
        <GridActionsCellItem
          key="view"
          icon={<Tooltip title="Buka Detail"><FileDownload sx={{ color: '#3B82F6' }} /></Tooltip>}
          label="Buka"
          onClick={() => window.location.href = `/reports/${params.row.id}`}
          showInMenu={false}
        />,
      ],
    },
  ], []);

  return (
    <>
      <ToastContainer toasts={toasts} onRemove={removeToast} />
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        {/* Header dengan controls */}
      {isRefreshing && (
          <Box
            sx={{
              bgcolor: '#EFF6FF',
              border: '1px solid #BFDBFE',
              borderRadius: 2,
              p: 1,
              display: 'flex',
              alignItems: 'center',
              gap: 1,
              fontSize: '0.875rem',
              color: '#1E40AF',
              animation: 'pulse 2s infinite',
            }}
          >
            <Box
              sx={{
                width: 8,
                height: 8,
                borderRadius: '50%',
                bgcolor: '#3B82F6',
                animation: 'pulse 1s infinite',
              }}
            />
            Memperbarui antrian realtime...
          </Box>
        )}

        <Paper
          elevation={0}
          sx={{
            p: 2,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            border: '1px solid #E5E7EB',
            borderRadius: 3,
          }}
        >
          <Box sx={{ fontWeight: 700, fontSize: '1.25rem', color: '#111827' }}>
            Antrian Laporan Warga
          </Box>
          
          <Box sx={{ display: 'flex', gap: 2, alignItems: 'center', flexWrap: 'wrap' }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <input
            type="checkbox"
            aria-label="Tampilkan hanya status aktif"
            checked={onlyActive}
            onChange={(e) => setOnlyActive(e.target.checked)}
                style={{
                  width: 16,
                  height: 16,
                  cursor: 'pointer',
                }}
              />
              <Box component="label" sx={{ fontSize: '0.875rem', color: '#6B7280', cursor: 'pointer' }}>
                Tampilkan hanya aktif (pending, diproses, menunggu verifikasi)
              </Box>
            </Box>

            {isAdminRW && (
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                <input
                  type="checkbox"
                  aria-label="Tampilkan yang diteruskan ke RW"
                  checked={showEscalated}
                  onChange={(e) => setShowEscalated(e.target.checked)}
                  style={{
                    width: 16,
                    height: 16,
                    cursor: 'pointer',
                  }}
                />
                <Box component="label" sx={{ fontSize: '0.875rem', color: '#6B7280', cursor: 'pointer' }}>
                  Diteruskan ke RW
                </Box>
              </Box>
            )}
            
            <Button
              variant="outlined"
              startIcon={<FileDownload />}
              onClick={handleExportExcel}
              disabled={reports.length === 0}
              sx={{
                borderColor: '#3B82F6',
                color: '#3B82F6',
                '&:hover': {
                  borderColor: '#2563EB',
                  bgcolor: '#EFF6FF',
                },
              }}
            >
              Export Excel
            </Button>
          </Box>
        </Paper>

        {/* DataGrid */}
        <Paper
          elevation={0}
          sx={{
            height: 600,
            width: '100%',
            border: '1px solid #E5E7EB',
            borderRadius: 3,
            '& .MuiDataGrid-root': {
              border: 'none',
            },
            '& .MuiDataGrid-cell': {
              borderBottom: '1px solid #F3F4F6',
            },
            '& .MuiDataGrid-columnHeaders': {
              bgcolor: '#F9FAFB',
              borderBottom: '2px solid #E5E7EB',
            },
            '& .MuiDataGrid-footerContainer': {
              borderTop: '1px solid #E5E7EB',
            },
          }}
        >
          <DataGrid
            rows={reports}
            columns={columns}
            loading={loading}
            disableRowSelectionOnClick
            pageSizeOptions={[10, 25, 50, 100]}
            initialState={{
              pagination: {
                paginationModel: { pageSize: 10 },
              },
              sorting: {
                sortModel: [{ field: 'created_at', sort: 'desc' }],
              },
            }}
            slots={{
              toolbar: GridToolbar,
            }}
            slotProps={{
              toolbar: {
                showQuickFilter: true,
                quickFilterProps: { debounceMs: 500 },
                printOptions: { disableToolbarButton: true },
              },
            }}
            sx={{
              '& .MuiDataGrid-toolbarContainer': {
                p: 2,
                borderBottom: '1px solid #E5E7EB',
              },
              '& .MuiDataGrid-row:hover': {
                bgcolor: '#F9FAFB',
              },
            }}
          />
        </Paper>
      </Box>
    </>
  );
}
