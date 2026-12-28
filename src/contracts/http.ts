export type ApiErrorCode =
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "APPROVAL_REQUIRED"
  | "VALIDATION_ERROR"
  | "NOT_FOUND"
  | "ROSTER_LIMIT"
  | "CONSTANT_LOCKED"
  | "ROUND_INCOMPLETE"
  | "ROUND_INACTIVE"
  | "ASSIGNMENT_REQUIRED"
  | "VERSION_CONFLICT"
  | "LEADERBOARD_PRIVATE"
  | "UPLOAD_INVALID"
  | "RATE_LIMITED"
  | "DUPLICATE_RESOURCE"
  | "HISTORY_CONFLICT"
  | "INTERNAL_ERROR";

export type ApiErrorBody = {
  error: {
    code: ApiErrorCode;
    message: string;
    fieldErrors?: Record<string, string>;
    requestId: string;
  };
};

export type ApiSuccess<T> = { data: T };
