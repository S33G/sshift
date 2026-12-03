import { describe, expect, it } from 'vitest'
import fixtures from '../fixtures/public-keys.json'
import expected from '../fixtures/fingerprints.json'
import { analyseKey, makeReport, rotationWarning, summarise } from '../lib/audit'
import { exportJson, exportMarkdown } from '../lib/export'
import { parseKey } from '../lib/ssh'

const pack = (name:string, ...fields:(string|Uint8Array)[]) => name+' '+Buffer.concat([name,...fields].flatMap(field=>{
  const bytes = Buffer.from(typeof field === 'string' ? new TextEncoder().encode(field) : field)
  const count = Buffer.alloc(4); count.writeUInt32BE(bytes.length)
  return [count,bytes]
})).toString('base64')
describe('SSH audit', ()=>{
  it('agrees with ssh-keygen for generated keys and exercises all RSA bands', async ()=>{
    const report = await makeReport('fixture', fixtures)
    expect(report.keys.map(k=>({id:k.id,bits:k.keySizeBits,fingerprint:k.fingerprint}))).toEqual(expected)
    expect(report.keys.map(k=>k.ruleId)).toEqual(['ED25519','RSA-MID','RSA-HIGH','ECDSA','RSA-HIGH','ECDSA','ECDSA','RSA-LOW','DSA'])
    expect(report.keys[0].quantumResistant).toBe(false)
  })
  it('classifies wire-format security keys and hybrid keys without inferring actual hardware', async ()=>{
    const point = Uint8Array.of(4,...new Uint8Array(64))
    const result = await Promise.all([
      pack('sk-ssh-ed25519@openssh.com',new Uint8Array(32),'ssh:'),
      pack('sk-ecdsa-sha2-nistp256@openssh.com','nistp256',point,'ssh:'),
      pack('ssh-mldsa44-ed25519',new Uint8Array(1344)),
      pack('ssh-new@fixture','opaque')
    ].map((key,id)=>analyseKey({id,key})))
    expect(result.map(k=>k.hardwareBackedFormat)).toEqual([true,true,false,null])
    expect(result.map(k=>k.quantumResistant)).toEqual([false,false,true,null])
    expect(result[3].status).toBe('unknown')
    expect(result[3].fingerprint).toMatch(/^SHA256:/)
  })
  it.each([
    'ssh-ed25519 **', 'ssh-rsa '+ 'a'.repeat(24001), 'ssh-ed25519 AAAA',
    'ssh-rsa '+fixtures[0].key.split(' ')[1], pack('ssh-ed25519',new Uint8Array(31)),
    pack('ssh-ed25519',new Uint8Array(32),'trailing'), pack('ssh-rsa',Uint8Array.of(3),Uint8Array.of(0,1)),
    pack('ssh-mldsa44-ed25519',new Uint8Array(1343)),
    pack('ecdsa-sha2-nistp384','nistp256',Uint8Array.of(4,...new Uint8Array(64))),
    'ssh-ed25519 '+btoa('\xff\xff\xff\xff'), 'ssh-ed25519 AAAA\ncomment'
  ])('flags malformed or oversized key %#', async key=>{
    expect(()=>parseKey(key)).toThrow()
    const item = await analyseKey({id:1,key})
    expect(item).toMatchObject({status:'invalid',fingerprint:null,quantumResistant:null})
  })
  it('reports unclassified records and preserves completeness, limitations, warnings and dates in both exports', async ()=>{
    const report = await makeReport('fixture',[...fixtures.slice(0,2),{id:101,key:'invalid'}],'Later page failed.')
    expect(summarise(report.keys)).toMatchObject({total:3,nonRsa:1,rsa:1,pq:0,unclassified:1,invalid:1,unknown:0})
    expect(JSON.parse(exportJson(report))).toMatchObject({policyVersion:'1.0.0',completeness:'partial',rotationWarning})
    const markdown = exportMarkdown(report)
    expect(markdown).toContain('partial')
    expect(markdown).toContain('Rotation warning')
    expect(markdown).toContain('## Limitations')
    expect(report.analysedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/)
    expect(exportMarkdown(await makeReport('fixture', []))).toContain('Not applicable')
    expect(exportMarkdown({...report, partialReason:'<script>|[x](https://bad.test)'})).not.toContain('<script>')
  })
})
