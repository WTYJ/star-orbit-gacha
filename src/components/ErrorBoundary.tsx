import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error?.message || '页面渲染出现未知异常' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[ErrorBoundary]', error, info.componentStack);
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="error-boundary-shell">
        <div className="error-boundary-card panel-card">
          <AlertTriangle size={34} />
          <h1>界面遇到了一点意外</h1>
          <p>{this.state.message}</p>
          <div className="error-boundary-actions">
            <button className="button primary" onClick={() => window.location.reload()}>
              <RotateCcw size={15} /> 重新加载页面
            </button>
            <button
              className="button ghost"
              onClick={() => {
                try {
                  for (const key of Object.keys(localStorage)) {
                    if (key.startsWith('gacha-lab:v1:session:')) localStorage.removeItem(key);
                  }
                } catch {
                  // ignore
                }
                window.location.hash = '#/simulator/game-genshin';
                window.location.reload();
              }}
            >
              清空损坏的会话缓存并恢复
            </button>
          </div>
        </div>
      </div>
    );
  }
}
