"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useTheme } from "next-themes";
import { AlertTriangle, Bell, CheckCircle2, Info, XCircle, X } from "lucide-react";
import { cssTransition, ToastContainer, type IconProps } from "react-toastify";
import styles from "./AppToaster.module.css";

/* Compact dark-glass pills that drop in at the top center; swipe up/down to dismiss. Call sites stay unchanged. */
const transition = cssTransition({ enter: styles.enter, exit: styles.exit, collapse: false });

const icons = { success: CheckCircle2, error: XCircle, warning: AlertTriangle, info: Info, default: Bell } as const;

function ToastIcon({ type }: IconProps) {
  const Icon = icons[type] ?? Bell;
  return <span className={styles.icon} data-type={type}><Icon size={18} strokeWidth={2.25} aria-hidden="true" /></span>;
}

export function AppToaster() {
  const { resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return null;

  return createPortal(<ToastContainer
    className={styles.container}
    position="top-center"
    theme={resolvedTheme === "dark" ? "dark" : "light"}
    autoClose={4000}
    limit={3}
    hideProgressBar
    closeOnClick={false}
    pauseOnHover
    pauseOnFocusLoss
    draggable
    draggableDirection="y"
    draggablePercent={45}
    transition={transition}
    icon={ToastIcon}
    closeButton={({ closeToast }) => <button type="button" className={styles.close} aria-label="Fechar notificação" onClick={closeToast}><X size={15} aria-hidden="true" /></button>}
  />, document.body);
}
