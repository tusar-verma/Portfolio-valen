/* THIS FILE WAS GENERATED AUTOMATICALLY BY PAYLOAD. */
/* DO NOT MODIFY IT BECAUSE IT COULD BE REWRITTEN AT ANY TIME. */
import config from '@payload-config'
import '@payloadcms/next/css'
import type { ServerFunctionClient } from 'payload'
import { handleServerFunctions, RootLayout } from '@payloadcms/next/layouts'
import { connection } from 'next/server'
import React from 'react'

import { importMap } from './admin/importMap.js'
import './custom.scss'

// Cache Components (ADR-0003): el admin lee la sesión en cada pedido, no puede ser instantáneo.
// Opt-out oficial de Next 16 (guides/authentication-with-cache-components). Reaplicar si Payload
// regenera este archivo.
export const instant = false

type Args = {
  children: React.ReactNode
}

const serverFunction: ServerFunctionClient = async function (args) {
  'use server'
  return handleServerFunctions({
    ...args,
    config,
    importMap,
  })
}

// El admin es siempre dinámico: `connection()` marca el pedido como de tiempo real antes de que
// Payload lea la sesión (usa `new Date()` al validar el token). Sin esto, el prerender de
// validación de Next 16 lo reporta como "Blocking Route".
const Layout = async ({ children }: Args) => {
  await connection()
  return (
    <RootLayout config={config} importMap={importMap} serverFunction={serverFunction}>
      {children}
    </RootLayout>
  )
}

export default Layout
