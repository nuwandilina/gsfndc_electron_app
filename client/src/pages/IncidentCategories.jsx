import React from 'react';
import { S } from '../lib/runtime.js';
import { UI } from '../actions.js';
import { Card, PageHeader, ResponsiveTable } from '../components/ui.jsx';
import { icon } from '../lib/widgets.jsx';

export function pageIncidentCategories() {
  const current = S.incidentCategories.find(category => category.id === S.incidentCategoryEditId);
  const editing = !!current;
  return (
    <>
      <PageHeader title="Incident categories" subtitle="Manage the categories available when reporting incidents." />
      <Card>
        <h2>{editing ? 'Edit category' : 'Add category'}</h2>
        <form key={current?.id || 'new'} className="form-inline" onSubmit={event => { event.preventDefault(); UI.saveIncidentCategory(); }}>
          <label className="sr-only" htmlFor="ic_name">Category name</label>
          <input className="form-control mr-2 mb-2" id="ic_name" maxLength="100" required defaultValue={current?.name || ''} placeholder="Category name" style={{ minWidth: 280 }} />
          <button className="btn btn-primary mr-2 mb-2" type="submit">{icon(editing ? 'edit' : 'add', 18)}{editing ? 'Save changes' : 'Add category'}</button>
          {editing ? <button className="btn btn-outline-secondary mb-2" type="button" onClick={() => UI.cancelIncidentCategoryEdit()}>Cancel</button> : null}
        </form>
      </Card>
      <Card>
        <h2>Existing categories</h2>
        {!S.incidentCategories.length ? <p className="muted">No categories have been added.</p> : (
          <ResponsiveTable>
            <thead><tr><th>Category</th><th className="text-right">Actions</th></tr></thead>
            <tbody>{S.incidentCategories.map(category => (
              <tr key={category.id}>
                <td>{category.name}</td>
                <td className="text-right">
                  <button className="btn btn-sm btn-outline-primary mr-2" onClick={() => UI.editIncidentCategory(category.id)}>{icon('edit', 16)}Edit</button>
                  <button className="btn btn-sm btn-outline-danger" onClick={() => UI.deleteIncidentCategory(category.id)}>{icon('del', 16)}Delete</button>
                </td>
              </tr>
            ))}</tbody>
          </ResponsiveTable>
        )}
      </Card>
    </>
  );
}
