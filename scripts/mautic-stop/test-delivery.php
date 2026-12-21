<?php
ini_set('display_errors','0');ini_set('log_errors','0');
try {
 require '/var/www/html/vendor/autoload.php';
 require '/tmp/ApplyStopBundle/EventListener/StopSubscriber.php';
 if (!defined('MAUTIC_TABLE_PREFIX')) define('MAUTIC_TABLE_PREFIX','');
 $parameters=[];require '/var/www/html/config/local.php';$p=$parameters;
 $c=Doctrine\DBAL\DriverManager::getConnection(['driver'=>'pdo_mysql','host'=>$p['db_host'],'dbname'=>$p['db_name'],'user'=>$p['db_user'],'password'=>$p['db_password']]);
 unset($p,$parameters);
 $c->executeStatement('CREATE TEMPORARY TABLE leads (id INT PRIMARY KEY,apply_started_at DATETIME NULL,apply_followup_passed_at DATETIME NULL)');
 $c->executeStatement("INSERT INTO leads VALUES(501,'2026-09-07 12:00:00',NULL),(502,NULL,NULL)");
 $listener=new MauticPlugin\ApplyStopBundle\EventListener\StopSubscriber($c);
 $message=new Mautic\EmailBundle\Mailer\Message\MauticMessage();
 $message->from('sender@example.invalid')->to('stop@example.invalid')->subject('Synthetic delivery guard test')->text('No send');
 $message->addMetadata('stop@example.invalid',['leadId'=>501,'emailId'=>1]);
 // Exercise metadata persistence through async serialization.
 $message=unserialize(serialize($message));
 foreach([true,false] as $queued){
  $e=new Symfony\Component\Mailer\Event\MessageEvent(clone $message,Symfony\Component\Mailer\Envelope::create($message),'null://null',$queued);
  $listener->beforeDelivery($e);if(!$e->isRejected())throw new Exception('stopped_not_rejected');
 }
 $message->to('stop@example.invalid','continue@example.invalid');
 $message->addMetadata('continue@example.invalid',['leadId'=>502,'emailId'=>1]);
 $e=new Symfony\Component\Mailer\Event\MessageEvent($message,Symfony\Component\Mailer\Envelope::create($message),'null://null');
 $listener->beforeDelivery($e);
 if($e->isRejected()||count($e->getEnvelope()->getRecipients())!==1||$e->getEnvelope()->getRecipients()[0]->getAddress()!=='continue@example.invalid'||count($message->getMetadata())!==1)throw new Exception('batch_filter_failed');
 $message->clearMetadata();$message->to('stop@example.invalid');$message->addMetadata('stop@example.invalid',['leadId'=>501,'emailId'=>99]);
 $e=new Symfony\Component\Mailer\Event\MessageEvent($message,Symfony\Component\Mailer\Envelope::create($message),'null://null');$listener->beforeDelivery($e);
 if($e->isRejected())throw new Exception('unrelated_email_rejected');
 foreach ([9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24] as $emailId) {
  $message->clearMetadata();$message->addMetadata('stop@example.invalid',['leadId'=>501,'emailId'=>$emailId]);
  foreach ([true,false] as $queued) {
   $copy=unserialize(serialize($message));
   $e=new Symfony\Component\Mailer\Event\MessageEvent($copy,Symfony\Component\Mailer\Envelope::create($copy),'null://null',$queued);
   $listener->beforeDelivery($e);if(!$e->isRejected())throw new Exception('new_sequence_stop_not_rejected_'.$emailId);
  }
 }
 $c->executeStatement("UPDATE leads SET apply_started_at=NULL,apply_followup_passed_at='2026-09-22 00:00:00' WHERE id=501");
 foreach ([25,26,27] as $emailId) {
  $message->clearMetadata();$message->addMetadata('stop@example.invalid',['leadId'=>501,'emailId'=>$emailId]);
  $message->to('stop@example.invalid');$envelope=new Symfony\Component\Mailer\Envelope(new Symfony\Component\Mime\Address('sender@example.invalid'),[new Symfony\Component\Mime\Address('stop@example.invalid')]);
  $e=new Symfony\Component\Mailer\Event\MessageEvent($message,$envelope,'test',false);
  $listener->beforeDelivery($e);if(!$e->isRejected())throw new Exception('applicant_followup_stop_not_rejected_'.$emailId);
 }
 $c->close();echo "PASS: stopped mail rejected before queue and after serialization; mixed batch preserves other recipient; unrelated email unaffected. No transport invoked; temporary fixtures only.\n";
} catch(Throwable $e){echo 'delivery_guard_test_failed: '.get_class($e).': '.$e->getMessage()."\n";exit(1);}
