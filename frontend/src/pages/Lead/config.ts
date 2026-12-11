export const fields = {
  client: {
    type: 'search',
    label: 'client',
    entity: 'client',
    displayLabels: ['name'],
    searchFields: 'name,email,phone',
    outputValue: '_id',
    dataIndex: ['client', 'name'],
    withRedirect: true,
    urlToRedirect: '/customer',
    redirectLabel: 'add_new_client',
  },
  firstName: {
    type: 'string',
    label: 'contact',
    required: true,
  },
  lastName: {
    type: 'string',
    label: 'last_name',
  },
  company: {
    type: 'string',
    label: 'company',
  },
  email: {
    type: 'email',
  },
  phone: {
    type: 'phone',
  },
  jobTitle: {
    type: 'string',
    label: 'job_title',
  },
  country: {
    type: 'country',
  },
  address: {
    type: 'string',
  },
  status: {
    type: 'selectWithTranslation',
    options: [
      { value: 'new', label: 'new', color: 'blue' },
      { value: 'reached', label: 'reached', color: 'gold' },
      { value: 'interested', label: 'interested', color: 'green' },
      { value: 'not interested', label: 'not interested', color: 'default' },
    ],
    defaultValue: 'new',
    renderAsTag: true,
  },
  source: {
    type: 'string',
  },
  notes: {
    type: 'textarea',
  },
  created: {
    type: 'date',
    disableForForm: true,
  },
};
