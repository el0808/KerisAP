import assert from 'node:assert/strict'
import {test} from 'node:test'
import {previewModel} from '../model/preview.js'

test('authoring preview preserves print detail and concealed wire paths outside the interactive model',()=>{
 const parts=previewModel()
 const has=group=>parts.some(p=>p.group===group&&p.verts.length&&p.idx.length)
 for(const name of ['Cover','Keys','Underside_legend','Battery_wires','Board_silkscreen','Battery_label']) assert.ok(has(name),name)
 assert.ok(!has('Inner_cheek'))
})
