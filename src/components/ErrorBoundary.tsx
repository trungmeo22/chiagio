import { Component, ErrorInfo, ReactNode } from 'react';
import { FIREBASE_DATABASE_ID, FIREBASE_PROJECT_ID } from '../firebase';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'Đã xảy ra lỗi không mong muốn.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('MedSlot ErrorBoundary caught:', error, info);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const isQuotaError =
      this.state.errorMessage.includes('Quota exceeded') ||
      this.state.errorMessage.includes('resource-exhausted');

    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
          <h1 className="text-base font-semibold text-slate-900">
            {isQuotaError
              ? 'Đã vượt hạn mức đọc/ghi Firestore trong ngày'
              : 'Đã xảy ra lỗi đồng bộ dữ liệu'}
          </h1>
          <p className="text-xs text-slate-600 leading-relaxed">
            {isQuotaError
              ? 'Cơ sở dữ liệu Firestore gói miễn phí sẽ tự đặt lại vào ngày hôm sau (00:00 giờ Thái Bình Dương), hoặc bạn có thể nâng cấp gói trên Firebase Console.'
              : 'Ứng dụng gặp lỗi khi truy cập cơ sở dữ liệu Firebase. Vui lòng tải lại trang hoặc đăng nhập lại.'}
          </p>
          {isQuotaError && (
            <a
              href={`https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/firestore/databases/${FIREBASE_DATABASE_ID}/data?openUpgradeDialog=true`}
              target="_blank"
              rel="noreferrer"
              className="inline-block text-xs font-medium text-teal-700 hover:underline"
            >
              Mở trang quản lý cơ sở dữ liệu {FIREBASE_DATABASE_ID}
            </a>
          )}
          <div className="pt-2 flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex h-9 items-center justify-center rounded-lg bg-teal-700 px-4 text-xs font-medium text-white hover:bg-teal-800 transition-colors"
            >
              Tải lại ứng dụng
            </button>
          </div>
        </div>
      </div>
    );
  }
}
