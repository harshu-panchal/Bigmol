import { Component, lazy, Suspense } from 'react';

const ErrorFallback = lazy(() => import('./ErrorFallback'));

class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null, errorInfo: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true };
  }

  componentDidCatch(error, errorInfo) {
    console.error('ErrorBoundary caught an error:', error, errorInfo);
    this.setState({
      error,
      errorInfo,
    });
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null, errorInfo: null });
    if (this.props.onReset) {
      this.props.onReset();
    }
  };

  render() {
    if (this.state.hasError) {
      return (
        <Suspense fallback={<div className="min-h-screen bg-gray-50 flex items-center justify-center p-4 text-sm text-gray-600">Something went wrong. Please reload the page.</div>}>
          <ErrorFallback
            error={this.state.error}
            errorInfo={this.state.errorInfo}
            onReset={this.handleReset}
            fallback={this.props.fallback}
          />
        </Suspense>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;

