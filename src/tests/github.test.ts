import { expect, it, vi } from 'vitest'
import { fetchKeys, nextPage, validUsername } from '../lib/github'
const signal = () => new AbortController().signal
const base = 'https://api.github.com/users/person/keys'
const paged = (n:number) => '<'+base+'?per_page=100&page='+n+'>; rel="next"'
const entry = (id:number) => ({id,key:'ssh-ed25519 AAAA'})
it('validates single-account usernames',()=>{
  expect(['octocat','name-2','b'].every(validUsername)).toBe(true)
  expect(['name--2','a/b','-b','user?','https://example.org','a'.repeat(40)].some(validUsername)).toBe(false)
})
it('paginates sequentially without credentials or redirects', async ()=>{
  const request = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json([entry(1)],{headers:{link:paged(2)}}))
    .mockResolvedValueOnce(Response.json([entry(2)]))
  expect(await fetchKeys('person',signal(),{request})).toEqual({keys:[entry(1),entry(2)]})
  expect(request.mock.calls[0][1]).toMatchObject({credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'})
  expect(request.mock.calls.map(([url])=>url)).toEqual([base+'?per_page=100',base+'?per_page=100&page=2'])
})
it('checks a full page even if CORS hides the Link header', async ()=>{
  const request = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json(Array.from({length:100},(_,i)=>entry(i+1))))
    .mockResolvedValueOnce(Response.json([]))
  expect((await fetchKeys('person',signal(),{request})).keys).toHaveLength(100)
  expect(request).toHaveBeenCalledTimes(2)
})
it.each(['https://other.test/users/person/keys?per_page=100&page=2',base+'?per_page=100&page=3',base+'?per_page=100&page=2&admin=yes',
  base.replace('/person/','/other/')+'?per_page=100&page=2',base.replace('https://','https://name@')+'?per_page=100&page=2'])('rejects unsafe or unrelated pagination %s', url=>{
  expect(()=>nextPage('<'+url+'>; rel="next"','person',1)).toThrow()
})
it('distinguishes empty, missing, rate-limited and malformed responses',async ()=>{
  const request = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json([])).mockResolvedValueOnce(new Response(null,{status:404}))
    .mockResolvedValueOnce(new Response(null,{status:403})).mockResolvedValueOnce(new Response(null,{status:429,headers:{'retry-after':'60'}}))
    .mockResolvedValueOnce(Response.json({unexpected:true}))
  expect((await fetchKeys('person',signal(),{request})).keys).toEqual([])
  await expect(fetchKeys('person',signal(),{request})).rejects.toThrow(/not found/)
  await expect(fetchKeys('person',signal(),{request})).rejects.toThrow(/rate-limited/)
  await expect(fetchKeys('person',signal(),{request})).rejects.toThrow(/try again after/i)
  await expect(fetchKeys('person',signal(),{request})).rejects.toThrow(/invalid key list/)
})
it('discloses partial reports after a later failure or request cap',async ()=>{
  const failure = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json([entry(1)],{headers:{link:paged(2)}}))
    .mockResolvedValueOnce(new Response(null,{status:500}))
  expect(await fetchKeys('person',signal(),{request:failure})).toMatchObject({keys:[entry(1)],partialReason:expect.stringContaining('500')})
  const request = vi.fn<typeof fetch>(async url=>{
    const n = Number(new URL(String(url)).searchParams.get('page') ?? 1)
    return Response.json([entry(n)],{headers:{link:paged(n+1)}})
  })
  expect(await fetchKeys('person',signal(),{request})).toMatchObject({keys:[1,2,3,4,5].map(entry),partialReason:expect.stringContaining('five-page')})
  expect(request).toHaveBeenCalledTimes(5)
})
it('rejects oversized responses and duplicate IDs on later pages',async ()=>{
  const request = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response('[]',{headers:{'content-length':'3000001'}}))
    .mockResolvedValueOnce(Response.json([entry(1)],{headers:{link:paged(2)}}))
    .mockResolvedValueOnce(Response.json([entry(1)]))
  await expect(fetchKeys('person',signal(),{request})).rejects.toThrow(/oversized/)
  expect(await fetchKeys('person',signal(),{request})).toMatchObject({keys:[entry(1)],partialReason:expect.stringContaining('duplicate')})
})
it('distinguishes timeout from caller cancellation',async ()=>{
  const request = vi.fn<typeof fetch>(async (_url,init)=>new Promise((_,reject)=>{
    init?.signal?.addEventListener('abort',()=>reject(init.signal?.reason),{once:true})
  }))
  await expect(fetchKeys('person',signal(),{request,timeoutMs:10})).rejects.toThrow(/timed out/)
  const controller = new AbortController()
  const cancelled = fetchKeys('person',controller.signal,{request})
  controller.abort()
  await expect(cancelled).rejects.toMatchObject({name:'AbortError'})
})
