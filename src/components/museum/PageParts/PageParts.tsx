/** Piezas chicas de las páginas públicas: título solo para lectores de pantalla y sala vacía. */

import Link from 'next/link'
import type { ReactNode } from 'react'

import { cx } from '../lib/helpers'
import { Plaque } from '../Plaque'
import styles from './PageParts.module.css'

/** Texto visible solo para lectores de pantalla (el `<h1>` cuando la escena ya dibuja el título). */
export function SrOnly({
  as: Tag = 'span',
  children,
}: {
  as?: 'h1' | 'span' | 'p'
  children: ReactNode
}) {
  return <Tag className={styles.srOnly}>{children}</Tag>
}

/** Cartela centrada con un mensaje y un link ("Esta sala todavía está vacía", "El museo se está armando"). */
export function Notice({
  title,
  headingLevel = 2,
  children,
  className,
}: {
  title?: ReactNode
  headingLevel?: 1 | 2
  children?: ReactNode
  className?: string
}) {
  return (
    <Plaque
      as="section"
      title={title}
      headingLevel={headingLevel}
      className={cx(styles.notice, className)}
    >
      {children}
    </Plaque>
  )
}

/** Link de la cartela con la pista de clickeable de D-04 (los links ya heredan `--ctx-link`). */
export function NoticeLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <p className={styles.noticeLink}>
      <Link href={href}>{children}</Link>
    </p>
  )
}
