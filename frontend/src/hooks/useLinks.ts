/**
 * useLinks.ts
 * Responsibility : React Query wrappers for all link-service endpoints
 * Pattern used   : Query/Mutation hooks with cache invalidation
 * Dependencies   : @tanstack/react-query, api/links.api, lib/utils
 */

import { useMutation, useQuery } from '@tanstack/react-query'
import {
  createLink,
  deleteLink,
  emptyBinAll,
  getLinkByCode,
  listLinks,
  permanentDeleteLink,
  restoreLink,
  updateLink,
} from '../api/links.api'
import { queryClient } from '../lib/utils'
import type { CreateLinkDto, LinkListParams, UpdateLinkDto } from '../types'

// ─── Queries ──────────────────────────────────────────────────────────────────

export const useLinks = (params: LinkListParams = {}) =>
  useQuery({
    queryKey: ['links', 'list', params],
    queryFn: () => listLinks(params),
  })

export const useLink = (code: string) =>
  useQuery({
    queryKey: ['links', code],
    queryFn: () => getLinkByCode(code),
    enabled: !!code,
  })

// ─── Mutations ────────────────────────────────────────────────────────────────

export const useCreateLink = () =>
  useMutation({
    mutationFn: (dto: CreateLinkDto) => createLink(dto),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['links'] }),
  })

export const useUpdateLink = () =>
  useMutation({
    mutationFn: ({ code, dto }: { code: string; dto: UpdateLinkDto }) => updateLink(code, dto),
    onSuccess: (_, { code }) => {
      queryClient.invalidateQueries({ queryKey: ['links'] })
      queryClient.invalidateQueries({ queryKey: ['links', code] })
    },
  })

export const useDeleteLink = () =>
  useMutation({
    mutationFn: (code: string) => deleteLink(code),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['links'] }),
  })

export const useRestoreLink = () =>
  useMutation({
    mutationFn: (code: string) => restoreLink(code),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['links'] }),
  })

export const usePermanentDeleteLink = () =>
  useMutation({
    mutationFn: (code: string) => permanentDeleteLink(code),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['links'] }),
  })

export const useEmptyBin = () =>
  useMutation({
    mutationFn: () => emptyBinAll(),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['links'] }),
  })
