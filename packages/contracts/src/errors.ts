/** Consistent API error envelope (see master spec: API Specification). */
export interface ApiFieldError {
  path: string;
  code: string;
  message: string;
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    requestId: string;
    fields?: ApiFieldError[];
  };
}
