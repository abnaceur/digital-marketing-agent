<?php
try {
    $recipient = getenv('MAUTIC_TEST_RECIPIENT');
    if (!filter_var($recipient, FILTER_VALIDATE_EMAIL)) {
        throw new InvalidArgumentException('Set MAUTIC_TEST_RECIPIENT to a valid test inbox');
    }
    define('MAUTIC_ROOT_DIR', getcwd());
    require 'app/config/bootstrap.php';
    $kernel = new AppKernel('prod', false);
    $kernel->boot();
    $model = $kernel->getContainer()->get('mautic.email.model.email');
    $email = $model->getEntity(25);
    if (!$email || !$email->isPublished()) throw new RuntimeException('Corrected email 25 is unavailable');
    if (str_contains($email->getCustomHtml(), 'color:#eef2fa') || !str_contains($email->getCustomHtml(), 'color:#222222')) {
        throw new RuntimeException('Visibility correction is not present');
    }
    $result = $model->sendSampleEmailToUser(
        $email,
        [['id'=>0,'email'=>$recipient,'firstname'=>'there','lastname'=>'']],
        ['firstname'=>'there','email'=>$recipient],
        [], [], false
    );
    echo json_encode(['emailId'=>25,'recipient'=>$recipient,'submitted'=>is_array($result)&&count($result)===0,'errorCount'=>is_array($result)?count($result):1]);
} catch (Throwable $exception) {
    echo json_encode(['submitted'=>false,'exceptionType'=>get_class($exception)]); exit(1);
}
