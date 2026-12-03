/**
 * Tipos comunes reutilizables en toda la aplicación
 */

// Theme types live in contexts/ThemeContext.tsx (Theme, ThemeMode, useTheme).
export type { Theme, ThemeMode } from "../contexts/ThemeContext";

// ============= Navigation Types =============

/**
 * Tipo base de navegación de React Navigation
 */
export interface BaseNavigation {
  navigate: (screen: string, params?: Record<string, unknown>) => void;
  goBack: () => void;
  push: (screen: string, params?: Record<string, unknown>) => void;
  pop: (count?: number) => void;
  popToTop: () => void;
  replace: (screen: string, params?: Record<string, unknown>) => void;
  reset: (state: unknown) => void;
  setParams: (params: Record<string, unknown>) => void;
  dispatch: (action: unknown) => void;
  getState: () => unknown;
  getParent: () => BaseNavigation | undefined;
}

/**
 * Route params genéricos
 */
export interface RouteParams {
  [key: string]: unknown;
}

// ============= Session/Exercise Types =============

/**
 * Set de ejercicio
 */
export interface ExerciseSet {
  id: string;
  weight: number;
  reps: number;
  completed: boolean;
  rir?: number;
  notes?: string;
}

/**
 * Ejercicio en sesión
 */
export interface SessionExercise {
  id: string;
  exerciseId: string;
  name: string;
  sets: ExerciseSet[];
  notes?: string;
  restTime?: number;
}

/**
 * Datos de sesión
 */
export interface SessionData {
  id: string;
  routineId: string;
  exercises: SessionExercise[];
  startTime: Date | string;
  endTime?: Date | string;
  duration?: number;
  notes?: string;
}

// ============= Error Types =============

/**
 * Error capturado en catch block
 */
export type CaughtError = Error | { message: string } | string | unknown;

function isTechnicalErrorMessage(message: string): boolean {
  const trimmed = message.trim();
  if (!trimmed) return true;

  // Network / fetch / Nest-Express raw failures should never reach end users.
  return (
    /^cannot\s+(get|post|put|patch|delete)\s+\//i.test(trimmed) ||
    /\/api\//i.test(trimmed) ||
    /\bECONNREFUSED\b/i.test(trimmed) ||
    /\bNetwork request failed\b/i.test(trimmed) ||
    /\bFailed to fetch\b/i.test(trimmed) ||
    /\bJSON Parse error\b/i.test(trimmed) ||
    /\bUnexpected token\b/i.test(trimmed)
  );
}

/**
 * Helper para extraer mensaje de error de forma segura
 */
export function getErrorMessage(error: CaughtError): string {
  let message = "Ha ocurrido un error. Inténtalo de nuevo.";

  if (error instanceof Error) {
    message = error.message;
  } else if (typeof error === "string") {
    message = error;
  } else if (error && typeof error === "object" && "message" in error) {
    message = String(error.message);
  }

  if (isTechnicalErrorMessage(message)) {
    return "No se pudo completar la operación. Inténtalo de nuevo.";
  }

  return message;
}

/**
 * Helper para extraer código de error HTTP
 */
export function getErrorStatusCode(error: CaughtError): number | undefined {
  if (error && typeof error === 'object' && 'statusCode' in error) {
    const code = (error as { statusCode: unknown }).statusCode;
    return typeof code === 'number' ? code : undefined;
  }
  return undefined;
}

// ============= Form Types =============

/**
 * Opciones de picker genérico
 */
export interface PickerOption<T = string> {
  label: string;
  value: T;
}

/**
 * Configuración de campo de formulario
 */
export interface FieldConfig {
  label: string;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  helperText?: string;
  errorText?: string;
}

// ============= List/Scroll Types =============

/**
 * Item de FlatList con key obligatorio
 */
export interface ListItem {
  key: string;
  [key: string]: unknown;
}

/**
 * Props de renderizado de FlatList
 */
export interface RenderItemProps<T> {
  item: T;
  index: number;
}

// ============= Style Types =============

/**
 * Estilo de React Native
 */
export type StyleProp = Record<string, unknown> | Array<Record<string, unknown>> | undefined;

/**
 * Objeto de estilos creado con StyleSheet
 */
export type StylesObject = Record<string, Record<string, unknown>>;
