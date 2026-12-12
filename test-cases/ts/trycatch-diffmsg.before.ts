async function notifyReviewers(form: FormValues) {
  try {
    await mailer.send(form.reviewers, 'review-requested');
  } catch (err) {
    logger.error(err);
    toast.error('Could not notify reviewers');
  }
}

export async function onSubmit(form: FormValues) {
  await api.saveDraft(form);
  await notifyReviewers(form);
  router.push('/drafts');
}
